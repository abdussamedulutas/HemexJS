'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Hemex = require('../Hemex.js');

function make(text) {
    const hmx = new Hemex();
    hmx.setText(text);
    return hmx;
}

// A small JSON subset: numbers, strings, arrays and objects.
function value(hmx) {
    hmx.skipWhiteSpace();
    const result = hmx.oneOf(object, array, h => h.readString(), h => h.readNumber());
    hmx.skipWhiteSpace();
    return result;
}
const comma = hmx => hmx.include(',', true);
function array(hmx) {
    hmx.expect('[');
    hmx.commit();
    const items = hmx.separatedBy(value, comma);
    hmx.expect(']');
    return items;
}
function object(hmx) {
    hmx.expect('{');
    hmx.commit();
    const pairs = hmx.separatedBy(h => {
        h.skipWhiteSpace();
        const key = h.readString();
        if (key === false) return false;
        h.commit();
        h.skipWhiteSpace();
        h.expect(':');
        return [key, value(h)];
    }, comma);
    hmx.expect('}');
    return Object.fromEntries(pairs);
}

test('error() carries the position and shows the line with a caret', () => {
    const hmx = make('one\n\ttwo three\r\nfour');
    hmx.setOffset(9);
    const error = hmx.error('Bad word');
    assert.strictEqual(error.message, 'Bad word at line 2, column 6\n  \ttwo three\n  \t    ^');
    assert.deepStrictEqual([error.line, error.column, error.offset], [2, 6, 9]);
    assert.strictEqual(hmx.getOffset(), 9);
    assert.throws(() => hmx.throw('Stop'), { message: /^Stop at line 2, column 6\n/ });
});

test('error() shortens long lines and keeps the caret under the character', () => {
    const hmx = make('a'.repeat(500) + '!' + 'b'.repeat(500));
    hmx.setOffset(500);
    const [, line, caret] = hmx.error('x').message.split('\n');
    assert.ok(line.length <= 90, String(line.length));
    assert.strictEqual(line[caret.indexOf('^')], '!');
    const emoji = make('😀😀x');
    emoji.setOffset(4);
    assert.strictEqual(emoji.error('x').message.split('\n')[2], '    ^');
});

test('commit() makes the error come out of every combinator', () => {
    assert.deepStrictEqual(value(make('[1, "a", {"b": [2]}]')), [['1', 10], 'a', { b: [['2', 10]] }]);
    const hmx = make('[1, 2, {"a" 3}]');
    assert.throws(() => value(hmx), { message: /^Expected ":" at line 1, column 13\n/, fatal: true });
    assert.strictEqual(hmx.getOffset(), 0);
    assert.strictEqual(hmx.offsetMap.length, 0);
});

test('a false result after commit() is an error too', () => {
    const hmx = make('=?');
    assert.throws(
        () => hmx.many(h => { h.expect('='); h.commit(); return h.readNumber(); }),
        { message: /^Unexpected "\?" at line 1, column 2\n/, fatal: true },
    );
    assert.strictEqual(hmx.getOffset(), 0);
    assert.throws(() => make('=').attempt(h => { h.expect('='); h.commit(); return false; }), /end of text/);
});

test('commit() ends with the attempt it was called in', () => {
    const hmx = make('[1]!');
    assert.strictEqual(hmx.attempt(h => { value(h); h.expect('?'); }), false);
    assert.strictEqual(hmx.attempt(h => { h.commit(); return true; }), true);
    assert.strictEqual(hmx.attempt(() => false), false);
    hmx.commit();
    assert.strictEqual(hmx.attempt(() => false), false);
});

test('commit() works in tokenize() and give()', () => {
    const rules = [{ type: 'string', match: h => { h.expect('"'); h.commit(); h.readUntil('"'); h.expect('"'); } }];
    const hmx = make('"abc');
    assert.throws(() => hmx.tokenize(rules), { fatal: true, column: 5 });
    assert.strictEqual(hmx.offsetMap.length, 0);

    hmx.syntax('open', h => { h.expect('"'); h.commit(); return false; });
    assert.throws(() => hmx.attempt(h => h.give('open')), { fatal: true });
    assert.strictEqual(hmx.getOffset(), 0);
    assert.strictEqual(hmx.offsetMap.length, 0);
});

test('commit() turns a thrown non-object into an error', () => {
    assert.throws(() => make('a').attempt(h => { h.commit(); throw 'plain'; }), { message: /^plain at line 1/, fatal: true });
});
