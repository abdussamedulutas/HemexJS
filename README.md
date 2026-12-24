# HemexJS

A small text reading and lexing library. One file, no dependencies.

```sh
npm install @saqut/hemex
```

Both `require('@saqut/hemex')` and `import Hemex from '@saqut/hemex'` work. Type definitions are included.

The idea: save the cursor with `beginPosition()`, try something, then keep it with `acceptPosition()` or go back with `rejectPosition()`.

## Examples

### A CSV line

```js
const assert = require('node:assert');
const Hemex = require('@saqut/hemex');

const hmx = new Hemex();
hmx.setText('name,"Ulutaş, A.","say ""hi""",,42');

function field() {
    if (!hmx.isChar('"')) return hmx.readUntil(',');
    let value = hmx.readBetween('"', '"');
    // Another quote right after the closing one means "" (an escaped quote).
    while (hmx.isChar('"')) value += '"' + hmx.readBetween('"', '"');
    return value;
}

const fields = [field()];
while (hmx.include(',', true)) fields.push(field());

assert.deepStrictEqual(fields, ['name', 'Ulutaş, A.', 'say "hi"', '', '42']);
```

### Tokens of an arithmetic expression

```js
const assert = require('node:assert');
const Hemex = require('@saqut/hemex');

const hmx = new Hemex();
hmx.setText('fiyat * (1 + 0.20)');

const tokens = hmx.tokenize([
    { type: 'space', match: /\s+/, skip: true },
    { type: 'number', match: /\d+(\.\d+)?/ },
    { type: 'name', match: h => h.readIdentifier() },
    { type: 'operator', match: /[-+*/]/ },
    { type: 'paren', match: /[()]/ },
]);

assert.deepStrictEqual(tokens.map(t => t.value), ['fiyat', '*', '(', '1', '+', '0.20', ')']);
assert.deepStrictEqual(tokens[3], { type: 'number', value: '1', line: 1, column: 10 });
```

### Trying and going back

```js
const assert = require('node:assert');
const Hemex = require('@saqut/hemex');

const hmx = new Hemex();
hmx.setText('10px');

// By hand: save the cursor, try, then accept or reject.
hmx.beginPosition();
hmx.readNumber();
if (hmx.include('%', true)) hmx.acceptPosition();
else hmx.rejectPosition();
assert.strictEqual(hmx.getOffset(), 0);

// attempt() does the same: false or a thrown error goes back.
const percent = hmx.attempt(() => {
    const number = hmx.readNumber();
    hmx.expect('%');
    return number;
});
assert.strictEqual(percent, false);
assert.strictEqual(hmx.getOffset(), 0);

assert.deepStrictEqual(hmx.readNumber(), ['10', 10]);
assert.strictEqual(hmx.readIdentifier(), 'px');
```

## API

Read methods return `false` when there is nothing to read, and the cursor does not move. An empty string is a successful result, so compare with `!== false`.

### Text and cursor

| Method | Description |
| --- | --- |
| `setText(text)`, `getText()` | Set the text (resets all positions), get it |
| `getOffset()`, `setOffset(n)` | Cursor of the current layer |
| `getLocation()` | `{ line, column, offset }`; line and column start at 1 |
| `nextChar()`, `toChar(n)` | Move forward by 1 or by `n` |
| `isEnd()` | `true` when the cursor is at the end |
| `getChar(n?)`, `isChar(c)` | Character at the cursor (or `n` after it), compare it |
| `peek(n = 1)`, `dump(n)` | The next `n` characters, without moving |

### Positions

| Method | Description |
| --- | --- |
| `beginPosition()` | Open a layer at the cursor |
| `acceptPosition()` | Close the layer and keep its cursor |
| `rejectPosition()` | Close the layer and go back |
| `positionRange()` | `[parent cursor, current cursor]` |
| `getPositionRange()` | The text in that range |

### Matching

| Method | Description |
| --- | --- |
| `lookAhead(text)` | Is `text` next? Does not move |
| `include(text, move?)` | Like `lookAhead`, moves past it when `move` is true |
| `includes(words, move?)` | The words that are next, or `false`; moves past the longest |
| `expect(text)` | Move past `text`, or throw `error(...)` |

### Reading

| Method | Description |
| --- | --- |
| `readWhile(fn)`, `of(fn)` | Read while `fn()` is true |
| `readUntil(text \| fn)` | Read up to `text` or until `fn()` is true; to the end if neither happens |
| `getLine()` | The rest of the line; moves past `\n` or `\r\n` |
| `readBetween(open, close)` | Content between a pair, counting nested pairs. It does not know about strings or comments inside |
| `readString()` | Single or double quoted string with escapes (`\n`, `\xHH`, `\uHHHH`, `\u{...}`), decoded |
| `readIdentifier()` | Unicode letters, digits, `_`, `$`; does not start with a digit |
| `readRegex(regex)` | Match of `regex` starting exactly at the cursor |
| `readNumber()` | `[source text, base]` for `12`, `-5`, `.5`, `1e+5`, `07`, `0xE7`, `0b10`. Throws on a second dot (`1.2.3`) |
| `readNumbers()`, `readLetters()`, `readWhiteSpace()` | Runs of ASCII digits, ASCII letters, white space |
| `skipWhiteSpace()` | Skip white space, return how many characters |

`isNumber()`, `isLetter()`, `isBigLetter()`, `isSmallLetter()` (ASCII) and `isWhiteSpace()` test the character at the cursor. `Hemex.WhiteSpace` lists the character codes counted as white space.

### Combining

Functions receive the `Hemex` object as their argument.

| Method | Description |
| --- | --- |
| `attempt(fn)` | Run `fn`; if it returns `false` or throws, go back and return `false` |
| `oneOf(...fns)` | Result of the first one that succeeds, or `false` |
| `sequence(...fns)` | Run all in order: array of their results, or go back and return `false` |
| `between(open, fn, close)` | Result of `fn` between the two texts, or `false`. Unlike `readBetween`, a `close` inside a string does not end it if `fn` reads the string. White space is not skipped for you |
| `many(fn)` | Array of results while `fn` succeeds and moves |
| `separatedBy(item, separator)` | Array of items; a trailing separator is not read |
| `tokenize(rules)` | Array of `{ type, value, line, column }` from the cursor to the end. Rules `{ type, match, skip? }` are tried in order; `match` is a string, a RegExp or a function. Throws if none matches |

`attempt`, `oneOf`, `sequence`, `between`, `many`, `separatedBy` and `tokenize` treat **every** thrown error as a failed match, including mistakes in your own code, unless `commit()` was called.

### Errors

| Method | Description |
| --- | --- |
| `commit()` | No going back: if the current `attempt` (or `oneOf`, `sequence`, `between`, `many`, `separatedBy`, `tokenize` rule, `give`) fails from here on, the error is thrown through all of them, with `fatal: true` |
| `error(message)` | An `Error` with `line`, `column`, `offset`, and the line with a `^` under the cursor in its message |
| `throw(message)` | Throw `error(message)` |

Call `commit()` once you know which construct you are reading, for example right after `{`. A missing `:` is then reported where it is:

```text
Expected ":" at line 1, column 13
  [1, 2, {"a" 3}]
              ^
```

### Loops and named syntax

| Method | Description |
| --- | --- |
| `each(fn)` | Call `fn` for every character until it returns a falsy value |
| `while(fn)` | Like `each`, but `fn` moves the cursor |
| `syntax(name, fn)` | Register `fn(hmx, result, ...args)` |
| `give(name, ...args)` | Run it in a layer (truthy return keeps the cursor) and return what was passed to `result` |

---

The saQut language's first lexer grew out of this library.
