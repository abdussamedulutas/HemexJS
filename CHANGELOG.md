# Changelog

## 1.0.0

### Breaking changes since 0.8.0

- `Hemex` is a `class`. Calling it without `new`, or `Hemex.call(this)` to inherit, now throws; use `extends`.
- `isEnd()` returns `true` at the end of the text. It used to return `true` while there was text left.
- `isBigLetter()` matches `A-Z` and `isSmallLetter()` matches `a-z`. They were swapped.
- `readNumber()` returns the source text: `"0.75"` gives `["0.75", 10]` (was `["075", 8]`), `".5"` gives `[".5", 10]` (was `["05", 10]`).
  - `"0"` is base 10. Only a leading zero followed by the digits 0-7 is base 8.
  - Signs and exponents are read: `"+3.46"`, `"-5"`, `"1e5"`, `"1e+5"`.
  - A lone `"."`, `"0x"` without digits or `"0b48"` no longer consume what is not a number.
  - Hexadecimal and binary numbers stop at a dot.
- `getLine()` moves past the line ending, and leaves the `\r` of `\r\n` out of the line.
- `readWhile()`/`of()` and the `read*` methods built on them return `""` when nothing is read. At the end of the text they used to return `false`.
- `readWhile()` returns a slice of the text. If the predicate moves the cursor and returns true, the characters it passed are part of the result.
- `includes()` only reports words that are fully present, and moves past the longest one found.
- `isWhiteSpace()` also accepts U+00A0, U+2028, U+2029 and U+FEFF.
- `syntaxs` and `offsetMap` belong to each instance. They are no longer shared through the prototype.
- `acceptPosition()` without an open layer does nothing. It used to set the cursor to `undefined`.
- `throw(message)` adds the line, column and a caret line to the message.
- `package.json` has an `exports` map: only the package root, `Hemex.js` and `package.json` can be loaded.

### Fixed

- `give()` threw on every call (`hmx is not defined`).
- `readNumber()` crashed on `"1e+5"` and leaked a global `isFloat`.

### Added

- `readWhile` (the documented `readWhileFunc` never existed; `of` stays as an alias).
- `peek`, `lookAhead`, `expect`, `skipWhiteSpace`, `readUntil`, `readBetween`, `readString`, `readIdentifier`, `readRegex`, `getLocation`.
- `attempt`, `oneOf`, `sequence`, `between`, `many`, `separatedBy`, `tokenize`.
- `commit()` and `error()` for error messages that point at the real problem.
- `import` support and TypeScript definitions (`Hemex.d.ts`).

### Performance

- Reading the cursor no longer allocates an array, and reads slice the text instead of collecting characters.
