const vscode = require('vscode');
const { plan, codeLines, scan, context, arrayVariables, simple } = require('./variables');

function config(doc) {
    return vscode.workspace.getConfiguration('cpHelper', doc.uri);
}

function provideCompletionItems(doc, position) {
    const before = doc.lineAt(position.line).text.slice(0, position.character);
    const prefix = /[A-Za-z_]\w*$/.exec(before)?.[0];
    if (!prefix || /(?:\.|->|::)\w*$/.test(before)) return [];

    const lines = codeLines(doc.getText());
    if (!lines[position.line].slice(0, position.character).endsWith(prefix)) return [];
    const { main, scopes } = scan(lines);
    const { arrays, loop, inMain } = context(scopes[position.line], main, position.line);
    if (!inMain) return [];

    const names = { ...simple };
    for (const array of arrays.values()) {
        for (const [kind, code] of Object.entries(arrayVariables(array))) {
            if (kind !== 'mid' || (loop && array.row < loop.row)) {
                names[kind + '_' + array.name] = code;
            }
        }
    }
    const custom = config(doc).get('variables', {});
    const items = [];
    for (const [name, code] of Object.entries({ ...names, ...custom })) {
        if (!name.startsWith(prefix) || typeof code !== 'string' || !code.trim()) continue;
        const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Snippet);
        item.detail = 'CP Helper · ' + code;
        item.insertText = name;
        item.sortText = '0' + name;
        items.push(item);
    }
    return items;
}

const editing = new Set();

async function declare(editor, first, last) {
    const doc = editor.document;
    if (editing.has(doc) || doc.languageId !== 'cpp') return;
    const indent = editor.options.insertSpaces ? ' '.repeat(editor.options.tabSize) : '\t';
    const edits = plan(doc.getText(), first, last, indent, config(doc).get('variables', {}));
    if (!edits.size) return;
    editing.add(doc);
    try {
        await editor.edit(builder => {
            for (const [row, declarations] of edits) {
                const text = [...declarations].join('\n');
                if (row === -1) builder.insert(new vscode.Position(0, 0), text + '\n');
                else builder.insert(doc.lineAt(row).range.end, '\n' + text);
            }
        });
    } finally {
        editing.delete(doc);
    }
}

function activate(context) {
    const selector = { language: 'cpp', scheme: '*' };
    const provider = vscode.languages.registerCompletionItemProvider(selector, { provideCompletionItems });
    let pending;
    const listener = vscode.workspace.onDidChangeTextDocument(event => {
        const editor = vscode.window.activeTextEditor;
        const doc = event.document;
        if (!editor || editor.document !== doc || doc.languageId !== 'cpp' || editing.has(doc)) return;
        if (event.reason) {
            clearTimeout(pending?.timer);
            pending = undefined;
            return;
        }
        if (event.contentChanges.length !== 1 || !config(doc).get('autoDeclare', true)) return;

        const change = event.contentChanges[0];
        if (!/[;{}\n]/.test(change.text)) return;
        const first = change.range.start.line;
        const last = first + change.text.split('\n').length - 1;
        // VS Code может прислать несколько изменений подряд при быстром вводе.
        clearTimeout(pending?.timer);
        if (pending?.doc !== doc) pending = { doc, first, last };
        pending.first = Math.min(pending.first, first);
        pending.last = Math.max(pending.last, last);
        pending.timer = setTimeout(() => {
            const range = pending;
            pending = undefined;
            if (vscode.window.activeTextEditor === editor) declare(editor, range.first, range.last);
        }, 90);
    });
    const command = vscode.commands.registerCommand('cpHelper.declare', () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) return declare(editor, 0, editor.document.lineCount - 1);
    });
    context.subscriptions.push(provider, listener, command, { dispose: () => clearTimeout(pending?.timer) });
}

module.exports = { activate };
