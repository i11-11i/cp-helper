const vscode = require('vscode');
const { visibleCode, contextVariables } = require('./variables');

const variables = {
    cnt: 'int cnt = 0;',
    sum: 'long long sum = 0;',
    ans: 'int ans = 0;',
    flag: 'bool flag = false;',
    key: 'int key = 0;',
    ptr: 'int* ptr = nullptr;',
    mn: 'int mn = INT_MAX;',
    mx: 'int mx = INT_MIN;',
    inf: 'const int INF = 1000000000;',
    eps: 'const double EPS = 1e-9;',
    mod: 'const int MOD = 1000000007;'
};

function activate(context) {
    const selector = { language: 'cpp', scheme: '*' };
    const provider = vscode.languages.registerCompletionItemProvider(selector, {
        provideCompletionItems(document, position) {
            const line = document.lineAt(position.line).text;
            const match = /^(\s*)(\w*);?\s*$/.exec(line);
            if (!match) {
                return [];
            }

            const prefix = match[2];
            const start = line.trim() ? match[1].length : position.character;
            const end = line.trim() ? line.trimEnd().length : position.character;
            if (position.character < start + prefix.length || position.character > end) {
                return [];
            }

            const range = new vscode.Range(position.line, start, position.line, end);
            const items = [];

            const text = document.getText(new vscode.Range(0, 0, position.line, 0));
            const code = visibleCode(text);
            if (code === null) {
                return [];
            }

            const config = vscode.workspace.getConfiguration('cpHelper', document.uri);
            const custom = config.get('variables', {});
            const suggestions = Object.entries({ ...variables, ...custom });
            for (const entry of contextVariables(code)) {
                if (!Object.hasOwn(custom, entry[0])) {
                    suggestions.push(entry);
                }
            }

            for (const [name, declaration, source] of suggestions) {
                if (!name.startsWith(prefix) || typeof declaration !== 'string' || !declaration.trim()) {
                    continue;
                }

                const label = source ? { label: name, description: source } : name;
                const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Snippet);
                item.insertText = declaration;
                item.filterText = position.character > start + prefix.length ? name + ';' : name;
                item.detail = declaration;
                item.range = range;
                item.sortText = '0' + name;
                items.push(item);
            }

            return items;
        }
    });

    context.subscriptions.push(provider);
}

module.exports = { activate };
