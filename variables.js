const simple = {
    n: 'int n = 0;', m: 'int m = 0;', k: 'int k = 0;',
    x: 'int x = 0;', y: 'int y = 0;', z: 'int z = 0;',
    cnt: 'int cnt = 0;', ans: 'long long ans = 0;',
    sum: 'long long sum = 0;', flag: 'bool flag = false;'
};

// Сохраняем номера строк, чтобы вставлять объявления в исходный документ.
function codeLines(text) {
    const ignored = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|R"(\w*)\([\s\S]*?(?:\)\1"|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g;
    return text.replace(ignored, part => part.replace(/[^\n]/g, ' ')).split(/\r?\n/);
}

function readArray(line) {
    const fixed = /^\s*(?:static\s+)?(const\s+)?(unsigned\s+int|long\s+long|int|double|float|char|bool)\s+(\w+)\s*\[\s*(\w+)\s*\]\s*(?:=\s*)?(?:\{.*\})?\s*;\s*$/;
    const dynamic = /^\s*(const\s+)?(unsigned\s+int|long\s+long|int|double|float|char|bool)\s*\*\s*(\w+)\s*=\s*new\s+(?:const\s+)?\2\s*\[\s*(\w+)\s*\]\s*(?:\(\s*\)|\{.*\})?\s*;\s*$/;
    const match = fixed.exec(line) || dynamic.exec(line);
    if (!match || !/^(?:[1-9]\d*|[A-Za-z_]\w*)$/.test(match[4])) return;
    const [, qualifier, type, name, size] = match;
    return { name, size, type, pointer: (qualifier || '') + type + '*' };
}

function arrayVariables({ name, size, type, pointer }) {
    const last = /^\d+$/.test(size) ? Number(size) - 1 : 'static_cast<int>(' + size + ') - 1';
    const total = /float|double/.test(type) ? 'double' : 'long long';
    const left = 'left_' + name;
    const right = 'right_' + name;
    return {
        sum: total + ' sum_' + name + ' = 0;',
        cnt: 'int cnt_' + name + ' = 0;',
        left: 'int ' + left + ' = 0;',
        right: 'int ' + right + ' = ' + last + ';',
        size: 'int size_' + name + ' = ' + size + ';',
        min: type + ' min_' + name + ' = std::numeric_limits<' + type + '>::max();',
        max: type + ' max_' + name + ' = std::numeric_limits<' + type + '>::lowest();',
        pos: 'int pos_' + name + ' = -1;',
        found: 'bool found_' + name + ' = false;',
        ptr: pointer + ' ptr_' + name + ' = ' + name + ';',
        end: pointer + ' end_' + name + ' = ' + name + ' + ' + size + ';',
        mid: 'int mid_' + name + ' = ' + left + ' + (' + right + ' - ' + left + ') / 2;'
    };
}

function recordNames(line, names) {
    const declaration = /\b(?:(?:unsigned|signed|long)\s+)?(?:auto|bool|char|short|int|long|unsigned|signed|float|double|string|\w+_t|[A-Z]\w*|vector<[^>]+>)(?:\s+|\s*[*&]+\s*)([^;()]+)/g;
    for (const match of line.matchAll(declaration)) {
        for (const part of match[1].split(',')) {
            const name = /^\s*[*&]*\s*(\w+)/.exec(part);
            if (name) names.add(name[1]);
        }
    }
}

// У каждого открытого блока свой список строк и ссылка на внешний блок.
function scan(lines) {
    const global = { names: new Set(), arrays: new Map() };
    const scopes = [];
    let block = global;
    let main;
    let header = '';
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#')) continue;
        const array = readArray(line);
        if (array) {
            block.arrays.set(array.name, { ...array, row: i });
        } else {
            const start = line.startsWith('{') ? header : line;
            for (const brace of line.match(/[{}]/g) || []) {
                if (brace === '{') {
                    block = { parent: block, row: i, names: new Set(), arrays: new Map(),
                        loop: /^(?:for\b|while\b|do\b)/.test(start) };
                    if (/\bmain\s*\(/.test(start)) main = block;
                } else if (block.parent) {
                    block = block.parent;
                }
            }
        }
        recordNames(line, block.names);
        scopes[i] = block;
        header = line;
    }
    return { scopes, main };
}

function context(block, main, row) {
    const arrays = new Map();
    const scopes = [];
    let loop;
    let inMain = false;
    for (let current = block; current; current = current.parent) {
        if (current === main) inMain = true;
        if (current.loop && current.row < row && !loop) loop = current;
        scopes.push(current);
        for (const [name, array] of current.arrays) {
            if (array.row < row && !arrays.has(name)) arrays.set(name, array);
        }
    }
    const declared = name => scopes.some(scope => scope.names.has(name));
    return { arrays, declared, loop, inMain };
}

function plan(text, first, last, indent = '    ', custom = {}) {
    const lines = codeLines(text);
    const { main, scopes } = scan(lines);
    const result = new Map();
    if (!main) return result;
    const variables = { ...simple, ...custom };
    const hasLimits = lines.some(line => /^\s*#\s*include\s*<(?:limits|bits\/stdc\+\+\.h)>/.test(line));

    function add(row, code, inside = false) {
        const spaces = lines[row].match(/^\s*/)[0] + (inside ? indent : '');
        if (!result.has(row)) result.set(row, new Set());
        result.get(row).add(spaces + code);
    }

    for (let i = first; i <= last && i < lines.length; i++) {
        const line = lines[i];
        if (!scopes[i] || /^\s*#/.test(line)) continue;
        const { arrays, declared, loop, inMain } = context(scopes[i], main, i);
        if (!inMain || i <= main.row) continue;
        const words = line.matchAll(/\b[A-Za-z_]\w*\b/g);
        for (const { 0: word, index } of words) {
            if (/(?:\.|->|::)\s*$/.test(line.slice(0, index)) || /^\s*\(/.test(line.slice(index + word.length))) continue;
            if (Object.hasOwn(variables, word)) {
                const code = variables[word];
                if (typeof code === 'string' && code.trim() && !declared(word)) add(main.row, code, true);
                continue;
            }
            const split = word.indexOf('_');
            if (split < 1) continue;
            const kind = word.slice(0, split);
            const array = arrays.get(word.slice(split + 1));
            if (!array) continue;
            const defs = arrayVariables(array);
            if (!Object.hasOwn(defs, kind) || declared(word)) continue;
            if (kind === 'mid') {
                if (!loop || array.row >= loop.row) continue;
                for (const side of ['left', 'right']) {
                    if (!declared(side + '_' + array.name)) add(array.row, defs[side]);
                }
                add(loop.row, defs.mid, true);
            } else {
                if ((kind === 'min' || kind === 'max') && !hasLimits) {
                    result.set(-1, new Set(['#include <limits>']));
                }
                add(array.row, defs[kind]);
            }
        }
    }
    return result;
}

module.exports = { plan, codeLines, scan, context, arrayVariables, simple };
