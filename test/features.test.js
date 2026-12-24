'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Hemex = require('../Hemex.js');

function make(text) {
    const hmx = new Hemex();
    hmx.setText(text);
    return hmx;
}

test('peek and lookAhead do not move', () => {
    const hmx = make('hello');
    assert.strictEqual(hmx.peek(), 'h');
    assert.strictEqual(hmx.peek(3), 'hel');
    assert.strictEqual(hmx.peek(99), 'hello');
    assert.strictEqual(hmx.lookAhead('he'), true);
    assert.strictEqual(hmx.lookAhead('x'), false);
    assert.strictEqual(hmx.getOffset(), 0);
});

test('expect moves, or throws with line and column', () => {
    const hmx = make('a\r\nbc');
    assert.strictEqual(hmx.expect('a\r\nb'), 'a\r\nb');
    assert.throws(() => hmx.expect('x'), { message: 'Expected "x" at line 2, column 2\n  bc\n   ^', line: 2, column: 2, offset: 4 });
    assert.strictEqual(hmx.getOffset(), 4);
});

test('getLocation', () => {
    const hmx = make('ab\n\ncd');
    const seen = [];
    for (let i = 0; i <= 6; i++) {
        hmx.setOffset(i);
        const { line, column } = hmx.getLocation();
        seen.push(`${line}:${column}`);
    }
    assert.deepStrictEqual(seen, ['1:1', '1:2', '1:3', '2:1', '3:1', '3:2', '3:3']);
    hmx.setText('x');
    assert.deepStrictEqual(hmx.getLocation(), { line: 1, column: 1, offset: 0 });
});

test('skipWhiteSpace', () => {
    const hmx = make(' \t\u00A0\uFEFFx ');
    assert.strictEqual(hmx.skipWhiteSpace(), 4);
    assert.strictEqual(hmx.getChar(), 'x');
    assert.strictEqual(hmx.skipWhiteSpace(), 0);
});

test('readUntil a text or a function', () => {
    const hmx = make('key=>value;rest');
    assert.strictEqual(hmx.readUntil('=>'), 'key');
    hmx.expect('=>');
    assert.strictEqual(hmx.readUntil(() => hmx.isChar(';')), 'value');
    assert.strictEqual(hmx.readUntil('?'), ';rest');
    assert.strictEqual(hmx.isEnd(), true);
    assert.strictEqual(make('ab cd').readUntil(Hemex.prototype.isWhiteSpace), 'ab');
});

test('readBetween counts nested pairs', () => {
    const hmx = make('(a(b)(c(d)))e');
    assert.strictEqual(hmx.readBetween('(', ')'), 'a(b)(c(d))');
    assert.strictEqual(hmx.getChar(), 'e');
    assert.strictEqual(make('<!--x-->').readBetween('<!--', '-->'), 'x');
    assert.strictEqual(make('|a|b|').readBetween('|', '|'), 'a');
    assert.strictEqual(make('()').readBetween('(', ')'), '');
    for (const bad of ['(a(b)', 'x()']) {
        const h = make(bad);
        assert.strictEqual(h.readBetween('(', ')'), false);
        assert.strictEqual(h.getOffset(), 0);
    }
    assert.throws(() => make('a').readBetween('', ')'));
});

test('readString decodes quotes and escapes', () => {
    const cases = [
        [String.raw`"abc"`, 'abc'],
        [String.raw`''`, ''],
        [String.raw`'it\'s "x"'`, 'it\'s "x"'],
        [String.raw`"a\n\t\\\"\/b"`, 'a\n\t\\"/b'],
        [String.raw`"\u0041\u{1F600}\x41\0\q"`, 'A\u{1F600}A\0q'],
        ['"a\\\r\nb"', 'ab'],
        ['"Çağrı 😀"', 'Çağrı 😀'],
    ];
    for (const [input, expected] of cases) {
        const hmx = make(input);
        assert.strictEqual(hmx.readString(), expected, input);
        assert.strictEqual(hmx.getOffset(), input.length, input);
    }
    for (const bad of ['abc', '"abc', '"a\nb"', String.raw`"\u12"`, String.raw`"\xZ1"`, String.raw`"\u{110000}"`, '"\\']) {
        const hmx = make(bad);
        assert.strictEqual(hmx.readString(), false, bad);
        assert.strictEqual(hmx.getOffset(), 0, bad);
    }
});

test('readIdentifier accepts Turkish and Unicode letters', () => {
    for (const name of ['çğıİöşü', 'ÇĞIİÖŞÜ', '_a1', '$x', 'şey_2', 'π', '変数', 'I\u0307stanbul']) {
        assert.strictEqual(make(name + ' =').readIdentifier(), name);
    }
    const hmx = make('1abc');
    assert.strictEqual(hmx.readIdentifier(), false);
    assert.strictEqual(hmx.getOffset(), 0);
});

test('readRegex only matches at the cursor', () => {
    const hmx = make('ab12');
    const digits = /\d+/g;
    assert.strictEqual(hmx.readRegex(digits), false);
    hmx.toChar(2);
    assert.strictEqual(hmx.readRegex(digits), '12');
    assert.strictEqual(digits.lastIndex, 0);
    assert.strictEqual(make('AB').readRegex(/ab/i), 'AB');
});

test('attempt keeps or restores the cursor', () => {
    const hmx = make('abc');
    assert.strictEqual(hmx.attempt(h => { h.nextChar(); return false; }), false);
    assert.strictEqual(hmx.attempt(h => { h.nextChar(); h.expect('z'); }), false);
    assert.strictEqual(hmx.getOffset(), 0);
    assert.strictEqual(hmx.attempt(h => h.expect('a')), 'a');
    assert.strictEqual(hmx.getOffset(), 1);
    assert.strictEqual(hmx.attempt(h => { h.nextChar(); return ''; }), '');
    assert.strictEqual(hmx.getOffset(), 2);
    assert.strictEqual(hmx.offsetMap.length, 0);
});

test('attempt closes layers left open by the callback', () => {
    const hmx = make('abc');
    hmx.attempt(h => { h.beginPosition(); h.nextChar(); return false; });
    assert.strictEqual(hmx.getOffset(), 0);
    hmx.attempt(h => { h.beginPosition(); h.nextChar(); return true; });
    assert.strictEqual(hmx.getOffset(), 1);
    assert.strictEqual(hmx.offsetMap.length, 0);
});

test('oneOf, many and separatedBy', () => {
    const hmx = make('1,2,3,x');
    const digit = () => hmx.readRegex(/\d/);
    const comma = () => hmx.include(',', true);
    assert.strictEqual(hmx.oneOf(() => hmx.expect('z'), digit), '1');
    assert.strictEqual(hmx.oneOf(() => false), false);
    hmx.setOffset(0);
    assert.deepStrictEqual(hmx.separatedBy(digit, comma), ['1', '2', '3']);
    assert.strictEqual(hmx.peek(2), ',x');
    assert.deepStrictEqual(hmx.separatedBy(digit, comma), []);
    assert.deepStrictEqual(make('aab').many(h => h.include('a', true)), [true, true]);
    assert.deepStrictEqual(make('a').many(() => true), []);
});

test('tokenize tries rules in order and reports positions', () => {
    const rules = [
        { type: 'space', match: /\s+/, skip: true },
        { type: 'keyword', match: 'let' },
        { type: 'name', match: h => h.readIdentifier() },
        { type: 'string', match: h => h.readString() },
        { type: 'punct', match: /[=;]/ },
    ];
    assert.deepStrictEqual(make('let ad =\n  "Ada";').tokenize(rules), [
        { type: 'keyword', value: 'let', line: 1, column: 1 },
        { type: 'name', value: 'ad', line: 1, column: 5 },
        { type: 'punct', value: '=', line: 1, column: 8 },
        { type: 'string', value: 'Ada', line: 2, column: 3 },
        { type: 'punct', value: ';', line: 2, column: 8 },
    ]);
});

test('tokenize throws on unknown input and restores the cursor', () => {
    const hmx = make('a\n ?');
    assert.throws(() => hmx.tokenize([{ type: 'x', match: /[a\s]/ }]), { line: 2, column: 2 });
    assert.strictEqual(hmx.getOffset(), 0);
    assert.strictEqual(hmx.offsetMap.length, 0);
    assert.throws(() => hmx.tokenize([{ type: 'empty', match: /x*/ }]), /Unexpected/);
});
