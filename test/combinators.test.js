'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Hemex = require('../Hemex.js');

function make(text) {
    const hmx = new Hemex();
    hmx.setText(text);
    return hmx;
}

test('sequence returns every result, or goes back', () => {
    const hmx = make('a=1;');
    const name = h => h.readIdentifier();
    const equals = h => h.include('=', true);
    const number = h => h.readNumber();
    assert.strictEqual(hmx.sequence(name, equals, name), false);
    assert.strictEqual(hmx.sequence(name, h => h.expect('?')), false);
    assert.strictEqual(hmx.getOffset(), 0);
    assert.deepStrictEqual(hmx.sequence(name, equals, number), ['a', true, ['1', 10]]);
    assert.strictEqual(hmx.getOffset(), 3);
    assert.deepStrictEqual(hmx.sequence(), []);
    assert.strictEqual(hmx.offsetMap.length, 0);
});

test('between reads the content with the function', () => {
    const hmx = make('{"}"}!');
    assert.strictEqual(hmx.between('{', h => h.readString(), '}'), '}');
    assert.strictEqual(hmx.getChar(), '!');
    const nested = h => h.between('(', () => h.many(nested), ')');
    assert.deepStrictEqual(make('(()(()))').attempt(nested), [[], [[]]]);
    assert.strictEqual(make('[]').between('[', () => '', ']'), '');
});

test('between goes back when a part is missing', () => {
    for (const text of ['x', '[x]', '[1', '[1)']) {
        const hmx = make(text);
        assert.strictEqual(hmx.between('[', h => h.readNumber(), ']'), false, text);
        assert.strictEqual(hmx.getOffset(), 0, text);
        assert.strictEqual(hmx.offsetMap.length, 0, text);
    }
});

test('commit() works inside between and sequence', () => {
    const content = h => { h.commit(); return h.readNumber(); };
    assert.throws(() => make('[1)').between('[', content, ']'), { message: /^Expected "\]" at line 1, column 3\n/, fatal: true });
    assert.throws(() => make('[x]').between('[', content, ']'), { message: /^Unexpected "x"/, fatal: true });
    const open = h => { h.expect('<'); h.commit(); return true; };
    assert.throws(() => make('<?').sequence(open, h => h.expect('>')), { message: /^Expected ">"/, fatal: true });
});
