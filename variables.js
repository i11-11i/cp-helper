function visibleCode(text) {
    const code = text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ' ');
    if (code.includes('/*')) {
        return null;
    }
    const blocks = [''];

    for (const part of code.split(/([{}])/)) {
        if (part === '{') {
            blocks.push('');
        } else if (part === '}') {
            if (blocks.length > 1) {
                blocks.pop();
            }
            blocks[blocks.length - 1] += ' ';
        } else {
            blocks[blocks.length - 1] += part;
        }
    }

    return blocks.join('\n');
}

function arrayVariables(code) {
    const arrays = new Map();
    const fixed = /\b((?:const\s+)?(?:unsigned\s+int|long\s+long|int|double|float|char|bool))\s+(\w+)\s*\[\s*(\w+)\s*\]\s*(?=;|=)/g;
    const dynamic = /\b((?:const\s+)?(unsigned\s+int|long\s+long|int|double|float|char|bool))\s*\*\s*(\w+)\s*=\s*new\s+(?:const\s+)?\2\s*\[\s*(\w+)\s*\]\s*(?=;|\(\s*\)\s*;)/g;

    const matches = [...code.matchAll(fixed), ...code.matchAll(dynamic)];
    for (const match of matches.sort((a, b) => a.index - b.index)) {
        const type = match[1];
        const [name, size] = match.slice(-2);
        if (/^([1-9]\d*|[a-zA-Z_]\w*)$/.test(size)) {
            arrays.set(name, { type: type.replace(/\s+/g, ' '), size });
        }
    }

    const result = [];
    if (arrays.size > 0) {
        result.push(['l', 'int l = 0;']);
    }
    for (const [name, { type, size }] of arrays) {
        const numeric = /^\d+$/.test(size);
        const last = numeric ? Number(size) - 1 : size + ' - 1';
        const end = numeric ? name + ' + ' + last : size + ' > 0 ? ' + name + ' + ' + last + ' : nullptr';
        result.push(
            ['left', type + '* left = ' + name + ';', name],
            ['right', type + '* right = ' + end + ';', name],
            ['r', 'int r = ' + last + ';', name],
            ['size', 'int size = ' + size + ';', name]
        );
    }
    return result;
}

function contextVariables(code) {
    const result = arrayVariables(code);

    if (/\bint\s+l\s*=/.test(code) && /\bint\s+r\s*=/.test(code)) {
        result.push(['mid', 'int mid = l + (r - l) / 2;']);
    }

    const types = new Set();
    for (const match of code.matchAll(/\bstruct\s+(\w+)/g)) {
        types.add(match[1]);
    }
    for (const type of types) {
        for (const name of ['head', 'tail', 'root', 'cur']) {
            result.push([name, type + '* ' + name + ' = nullptr;', type]);
        }
    }
    return result;
}

module.exports = { visibleCode, contextVariables };
