const assert = require('node:assert/strict');
const vscode = require('vscode');

async function complete(text, column) {
    const doc = await vscode.workspace.openTextDocument({ language: 'cpp', content: text });
    const line = doc.lineCount - 1;
    const position = new vscode.Position(line, column ?? doc.lineAt(line).text.length);
    const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', doc.uri, position);
    return list.items.filter(item => item.kind === vscode.CompletionItemKind.Snippet);
}

async function run() {
    const demo = await vscode.workspace.openTextDocument({ language: 'cpp', content: 'int main() {}' });
    await vscode.window.showTextDocument(demo);
    await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', demo.uri, new vscode.Position(0, 0));
    assert.ok(vscode.extensions.getExtension('i11-11i.cp-helper').isActive);

    for (const column of [7, 8]) {
        const [item] = await complete('    cnt;', column);
        assert.equal(item.insertText, 'int cnt = 0;');
        assert.equal(item.range.start.character, 4);
        assert.equal(item.range.end.character, 8);
    }

    const arrays = 'int a[500]{};\ndouble b[100];\n';
    const left = await complete(arrays + 'le');
    assert.deepEqual(left.map(i => i.insertText).sort(), ['double* left = b;', 'int* left = a;']);
    assert.deepEqual(left.map(i => i.label.description).sort(), ['a', 'b']);

    async function check(text, expected) {
        const items = await complete(text);
        assert.ok(items.some(i => i.insertText === expected), text + ' -> ' + expected);
    }
    await check('sum', 'long long sum = 0;');
    await check('mn', 'int mn = INT_MAX;');
    await check(arrays + 'right', 'int* right = a + 499;');
    await check(arrays + 'right', 'double* right = b + 99;');
    await check('double* b = new double[n];\nright', 'double* right = n > 0 ? b + n - 1 : nullptr;');
    await check('int l = 0;\nint r = 9;\nmid', 'int mid = l + (r - l) / 2;');
    await check('struct Node { int x; };\nroot', 'Node* root = nullptr;');
    await check('int* a = new int[n];\n{\nconst double a[3]{};\nright', 'const double* right = a + 2;');

    for (const text of ['x = cnt', '/*\ncnt', '// int a[5];\nleft', '{ int a[5]; }\nleft',
        'const char* s = "int a[5];";\nleft', 'int a[2][3];\nleft', 'int l = 0;\nmid']) {
        assert.equal((await complete(text)).length, 0, text);
    }
    console.log('CP Helper tests passed');
}

module.exports = { run };
