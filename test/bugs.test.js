'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Hemex = require('../Hemex.js');

function make(text) {
    const hmx = new Hemex();
    hmx.setText(text);
    return hmx;
}

test('readNumber returns the source text and the base', () => {
    const cases = [
        ['0.75', '0.75', 10], ['07', '07', 8], ['.5', '.5', 10], ['0', '0', 10],
        ['1e5', '1e5', 10], ['1e+5', '1e+5', 10], ['1E-5', '1E-5', 10],
        ['+3.46', '+3.46', 10], ['-5', '-5', 10], ['12', '12', 10],
        ['0xE7', '0xE7', 16], ['0X1f', '0X1f', 16], ['0b10', '0b10', 2], ['-0x1F', '-0x1F', 16],
        ['09', '09', 10], ['064.770', '064.770', 10], ['-1746.32e-20', '-1746.32e-20', 10],
    ];
    for (const [input, value, base] of cases) {
        const hmx = make(input);
        assert.deepStrictEqual(hmx.readNumber(), [value, base], input);
        assert.strictEqual(hmx.getOffset(), input.length, input);
    }
});

test('readNumber stops before what is not part of the number', () => {
    for (const [input, value] of [['1e', '1'], ['1e+', '1'], ['0x', '0'], ['0b48', '0'], ['5abc', '5']]) {
        const hmx = make(input);
        assert.deepStrictEqual(hmx.readNumber(), [value, 10], input);
        assert.strictEqual(hmx.getOffset(), value.length, input);
    }
});

test('readNumber returns false without moving when there is no number', () => {
    for (const input of ['', 'abc', '+', '-', '.', 'e5', '+.e']) {
        const hmx = make(input);
        assert.strictEqual(hmx.readNumber(), false, input);
        assert.strictEqual(hmx.getOffset(), 0, input);
    }
});

test('readNumber throws on a second dot and does not move', () => {
    const hmx = make('1.2.3');
    assert.throws(() => hmx.readNumber(), /dot/);
    assert.strictEqual(hmx.getOffset(), 0);
});

test('readNumber leaks no global', () => {
    make('1.5').readNumber();
    assert.strictEqual('isFloat' in globalThis, false);
});

test('give() works and rolls back on a falsy result', () => {
    const hmx = make('ab');
    hmx.syntax('a', (h, result) => { h.nextChar(); result('got'); return true; });
    hmx.syntax('no', (h, result) => { h.nextChar(); result('partial'); return false; });
    assert.strictEqual(hmx.give('a'), 'got');
    assert.strictEqual(hmx.getOffset(), 1);
    assert.strictEqual(hmx.give('no'), 'partial');
    assert.strictEqual(hmx.getOffset(), 1);
});

test('give() removes its layer when the callback throws', () => {
    const hmx = make('ab');
    hmx.syntax('boom', h => { h.nextChar(); throw new Error('boom'); });
    assert.throws(() => hmx.give('boom'), /boom/);
    assert.strictEqual(hmx.getOffset(), 0);
    assert.strictEqual(hmx.offsetMap.length, 0);
});

test('syntaxs and offsetMap are not shared between instances', () => {
    const a = make('x');
    const b = make('x');
    a.syntax('only-a', () => true);
    assert.strictEqual(b.syntaxs.has('only-a'), false);
    const c = new Hemex();
    const d = new Hemex();
    c.beginPosition();
    assert.strictEqual(d.offsetMap.length, 0);
});

test('isEnd() is true only at the end', () => {
    const hmx = make('a');
    assert.strictEqual(hmx.isEnd(), false);
    hmx.nextChar();
    assert.strictEqual(hmx.isEnd(), true);
    assert.strictEqual(make('').isEnd(), true);
});

test('loops that depend on isEnd() still run to the end', () => {
    let count = 0;
    make('abc').each(() => { count++; return true; });
    assert.strictEqual(count, 3);
    const hmx = make('abc');
    hmx.while(() => { hmx.nextChar(); return true; });
    assert.strictEqual(hmx.getOffset(), 3);
    assert.strictEqual(make('abc').readLetters(), 'abc');
});

test('isBigLetter and isSmallLetter', () => {
    assert.strictEqual(make('A').isBigLetter(), true);
    assert.strictEqual(make('A').isSmallLetter(), false);
    assert.strictEqual(make('a').isSmallLetter(), true);
    assert.strictEqual(make('a').isBigLetter(), false);
});

test('Unicode whitespace', () => {
    for (const code of [9, 10, 13, 32, 133, 160, 0x2028, 0x2029, 0xFEFF]) {
        assert.strictEqual(make(String.fromCharCode(code)).isWhiteSpace(), true, 'U+' + code.toString(16));
    }
});

test('getLine handles CRLF, LF and empty lines', () => {
    for (const text of ['a\r\n\r\nbc\r\n', 'a\n\nbc\n', 'a\r\n\nbc']) {
        const hmx = make(text);
        const lines = [];
        for (let i = 0; i < 10 && hmx.getOffset() < text.length; i++) lines.push(hmx.getLine());
        assert.deepStrictEqual(lines, ['a', '', 'bc'], JSON.stringify(text));
    }
    assert.strictEqual(make('').getLine(), '');
    assert.strictEqual(make('a\rb').getLine(), 'a\rb');
});

test('readWhile exists and of is an alias', () => {
    assert.strictEqual(typeof Hemex.prototype.readWhile, 'function');
    assert.strictEqual(Hemex.prototype.of, Hemex.prototype.readWhile);
    const hmx = make('name@host');
    assert.strictEqual(hmx.readWhile(() => !hmx.include('@', true)), 'name');
    assert.strictEqual(hmx.readWhile(() => true), 'host');
    assert.strictEqual(hmx.readWhile(() => true), '');
});

test('positionRange is [parent, current] at every depth', () => {
    const hmx = make('abcdefgh');
    hmx.nextChar();
    hmx.nextChar();
    assert.deepStrictEqual(hmx.positionRange(), [0, 2]);
    hmx.beginPosition();
    hmx.toChar(3);
    assert.deepStrictEqual(hmx.positionRange(), [2, 5]);
    assert.strictEqual(hmx.getPositionRange(), 'cde');
    hmx.beginPosition();
    hmx.nextChar();
    assert.deepStrictEqual(hmx.positionRange(), [5, 6]);
});

test('accept and reject without a layer do nothing', () => {
    const hmx = make('ab');
    hmx.nextChar();
    hmx.acceptPosition();
    hmx.rejectPosition();
    assert.strictEqual(hmx.getOffset(), 1);
});

test('includes() only reports words that are really there', () => {
    assert.strictEqual(make('ab').includes(['abcd']), false);
    const hmx = make('abx');
    assert.deepStrictEqual(hmx.includes(['a', 'abcd'], true), ['a']);
    assert.strictEqual(hmx.getOffset(), 1);
});
