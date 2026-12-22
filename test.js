const assert = require('node:assert/strict');
const vscode = require('vscode');
const { plan } = require('./variables');

async function open(content) {
    const doc = await vscode.workspace.openTextDocument({ language: 'cpp', content });
    return vscode.window.showTextDocument(doc);
}

async function typeAtEnd(editor, line, text) {
    const pos = editor.document.lineAt(line).range.end;
    editor.selection = new vscode.Selection(pos, pos);
    await vscode.commands.executeCommand('type', { text });
}

async function waitFor(doc, part) {
    for (let i = 0; i < 60; i++) {
        if (doc.getText().includes(part)) return;
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail('Expected ' + part + ' in ' + doc.getText());
}

async function run() {
    const editor = await open('int main() {\n    int a[5]{};\n    for (int i=0; i<5; ++i) {\n        sum_a += a[i]\n    }\n}');
    const doc = editor.document;
    await vscode.extensions.getExtension('i11-11i.cp-helper').activate();
    const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', doc.uri, new vscode.Position(3, 10));
    assert.ok(list.items.some(item => item.label === 'sum_a'), JSON.stringify(list.items.map(i => i.label)));
    assert.ok(!list.items.some(item => item.insertText === 'long long sum_a = 0;'));
    console.log('CP Helper inlineSuggest:', vscode.workspace.getConfiguration('editor', doc).get('inlineSuggest.enabled'));

    await typeAtEnd(editor, 3, ';');
    await waitFor(doc, 'long long sum_a = 0;');
    assert.equal(doc.lineAt(2).text, '    long long sum_a = 0;');
    assert.equal(doc.lineAt(4).text, '        sum_a += a[i];');
    assert.ok(!doc.getText().includes('left_a'));
    await vscode.commands.executeCommand('undo');
    assert.ok(!doc.getText().includes('long long sum_a'));
    await vscode.commands.executeCommand('cpHelper.declare');
    await waitFor(doc, 'long long sum_a = 0;');

    const loop = await open('int main() {\n    int a[500];\n    while (true) {\n        left_a = mid_a + 1\n    }\n}');
    await typeAtEnd(loop, 3, ';');
    await waitFor(loop.document, 'int mid_a = left_a + (right_a - left_a) / 2;');
    assert.equal(loop.document.lineAt(3).text, '    int right_a = 499;');
    assert.equal(loop.document.lineAt(5).text, '        int mid_a = left_a + (right_a - left_a) / 2;');
    assert.equal(plan(loop.document.getText(), 0, 100).size, 0);

    const multi = await open('int main() {\n    \n}');
    await typeAtEnd(multi, 1, 'std::cin >> n >> k;\n    double b[3];\n    sum_b += b[0];');
    await waitFor(multi.document, 'double sum_b = 0;');
    assert.equal(multi.document.lineAt(1).text, '    int n = 0;');
    assert.equal(multi.document.lineAt(2).text, '    int k = 0;');
    assert.equal(plan(multi.document.getText(), 0, 100).size, 0);

    const skip = 'int main() {\nint a[3];\nint x, y;\nlong long sum_a = 42;\nsum_a += x + y;\n' +
        '// left_a\n/* right_a */\nstd::cout << "flag";\nobj.n++;\nmid_a++;\nsum_missing++;\n}';
    assert.equal(plan(skip, 0, 100).size, 0);

    const example = 'int main()\n{\n    const double data_1[3]{};\n    int a[2];\n' +
        '    for (;;) {\n        if (flag) {\n            sum_a += a[mid_a];\n' +
        '            sum_data_1 += *ptr_data_1;\n        }\n    }\n}';
    const edits = plan(example, 0, 100);
    assert.deepEqual([...edits.get(1)], ['    bool flag = false;']);
    assert.deepEqual([...edits.get(2)], ['    double sum_data_1 = 0;', '    const double* ptr_data_1 = data_1;']);
    assert.deepEqual([...edits.get(3)], ['    long long sum_a = 0;', '    int left_a = 0;', '    int right_a = 1;']);
    assert.deepEqual([...edits.get(4)], ['        int mid_a = left_a + (right_a - left_a) / 2;']);
    const dynamic = plan('int main() {\nint n=3;\nint* p = new int[n];\nmax_p = *ptr_p;\n}', 0, 100);
    assert.deepEqual([...dynamic.get(-1)], ['#include <limits>']);
    assert.deepEqual([...dynamic.get(2)], ['int max_p = std::numeric_limits<int>::lowest();', 'int* ptr_p = p;']);
    assert.equal(plan('int main() {\nstd::cin >> n;\n}', 1, 1, '    ', { n: '' }).size, 0);
    assert.equal(plan('int main() {\n{ int a[4]; }\nsum_a++;\n}', 0, 10).size, 0);
    assert.equal(plan('int main() {\nint a[4];\nhead_Node = root; prod_a++; key++; res++;\n}', 0, 10).size, 0);
    console.log('CP Helper tests passed');
}

module.exports = { run };
