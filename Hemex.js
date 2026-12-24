'use strict';

/*
 * HemexJS - a small text reading and lexing library.
 *
 * The core idea: save the cursor with beginPosition(), try something, then keep
 * it with acceptPosition() or go back with rejectPosition().
 *
 * Read methods return false when there is nothing to read, and then the cursor
 * does not move. An empty string is a successful result.
 */

// All patterns below are sticky: they only match at lastIndex.
const NUMBER = /[+-]?(?:0[xX][0-9a-fA-F]+|0[bB][01]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/y;
const IDENTIFIER = /[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*/uy;
const ESCAPE = /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|[\n\r\u2028\u2029])|([^ux]))/y;
const SIMPLE_ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };

// Sticky copies of the patterns given to readRegex().
const stickyCache = new WeakMap();

function sticky(pattern) {
    let copy = stickyCache.get(pattern);
    if (!copy) {
        copy = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '') + 'y');
        stickyCache.set(pattern, copy);
    }
    return copy;
}

class Hemex {
    constructor() {
        /** Cursor of the root layer */
        this.offset = 0;
        /** Cursors of the layers opened by beginPosition() */
        this.offsetMap = [];
        this.text = '';
        this.length = 0;
        /** Callbacks registered with syntax() */
        this.syntaxs = new Map();
        /** One entry per running attempt() or give(), for commit() */
        this._frames = [];
        this._lineStarts = null;
        this._lineText = null;
    }

    /** Sets the text to read and resets every position. */
    setText(text) {
        this.text = text;
        this.length = text.length;
        this.offset = 0;
        this.offsetMap = [];
    }

    getText() {
        return this.text;
    }

    // ---------------------------------------------------------------- positions

    /** Opens a new layer that starts at the current cursor. */
    beginPosition() {
        this.offsetMap.push(this.getOffset());
    }

    /** Closes the current layer and moves its parent to the cursor. */
    acceptPosition() {
        if (this.offsetMap.length === 0) return;
        this.setOffset(this.offsetMap.pop());
    }

    /** Closes the current layer and goes back to the parent cursor. */
    rejectPosition() {
        this.offsetMap.pop();
    }

    getOffset() {
        const depth = this.offsetMap.length;
        return depth === 0 ? this.offset : this.offsetMap[depth - 1];
    }

    setOffset(n) {
        const depth = this.offsetMap.length;
        if (depth === 0) this.offset = n;
        else this.offsetMap[depth - 1] = n;
        return n;
    }

    getLastPosition() {
        return this.getOffset();
    }

    setLastPosition(n) {
        this.setOffset(n);
    }

    /** [parent cursor, current cursor]. Without a layer: [0, cursor]. */
    positionRange() {
        const depth = this.offsetMap.length;
        if (depth === 0) return [0, this.offset];
        const parent = depth === 1 ? this.offset : this.offsetMap[depth - 2];
        return [parent, this.offsetMap[depth - 1]];
    }

    /** The text between the parent cursor and the current cursor. */
    getPositionRange() {
        const [start, end] = this.positionRange();
        return this.text.slice(start, end);
    }

    /** { line, column, offset } of the cursor. line and column start at 1. */
    getLocation() {
        if (this._lineText !== this.text) {
            const starts = [0];
            for (let i = this.text.indexOf('\n'); i !== -1; i = this.text.indexOf('\n', i + 1)) {
                starts.push(i + 1);
            }
            this._lineStarts = starts;
            this._lineText = this.text;
        }
        const offset = this.getOffset();
        // Binary search for the last line that starts at or before the offset.
        let low = 0;
        let high = this._lineStarts.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (this._lineStarts[middle] <= offset) low = middle;
            else high = middle - 1;
        }
        return { line: low + 1, column: offset - this._lineStarts[low] + 1, offset };
    }

    // ----------------------------------------------------------------- errors

    /**
     * An Error for the cursor position, with line, column and offset. Its
     * message shows the line with a ^ under the cursor. It is not thrown.
     */
    error(message) {
        const { line, column, offset } = this.getLocation();
        const lineStart = offset - column + 1;
        let lineEnd = this.text.indexOf('\n', lineStart);
        if (lineEnd === -1) lineEnd = this.length;
        if (this.text[lineEnd - 1] === '\r') lineEnd--;
        // Long lines (minified JSON, XML) are cut around the cursor.
        const from = Math.max(lineStart, offset - 40);
        const to = Math.min(lineEnd, offset + 40);
        const head = from > lineStart ? '...' : '';
        const tail = to < lineEnd ? '...' : '';
        const shown = head + this.text.slice(from, to) + tail;
        // Tabs are kept, so that the caret lines up.
        const padding = (head + this.text.slice(from, offset)).replace(/[^\t]/gu, ' ');
        const error = new Error(`${message} at line ${line}, column ${column}\n  ${shown}\n  ${padding}^`);
        return Object.assign(error, { line, column, offset });
    }

    /** Throws error(message). */
    throw(message) {
        throw this.error(message);
    }

    // ------------------------------------------------------------- characters

    /** The character at the cursor, or n characters after it. '' outside the text. */
    getChar(n) {
        return this.text.charAt(n ? this.getOffset() + n : this.getOffset());
    }

    isChar(char) {
        return this.getChar() === char;
    }

    /** The next n characters, without moving. */
    peek(n = 1) {
        const offset = this.getOffset();
        return this.text.slice(offset, offset + n);
    }

    dump(n) {
        return this.peek(n);
    }

    isEnd() {
        return this.getOffset() >= this.length;
    }

    nextChar() {
        this.setOffset(this.getOffset() + 1);
    }

    toChar(n) {
        this.setOffset(this.getOffset() + n);
    }

    isNumber(reverse) {
        const c = this.text.charCodeAt(this.getOffset());
        const result = c >= 48 && c <= 57;
        return reverse ? !result : result;
    }

    isBigLetter(reverse) {
        const c = this.text.charCodeAt(this.getOffset());
        const result = c >= 65 && c <= 90;
        return reverse ? !result : result;
    }

    isSmallLetter(reverse) {
        const c = this.text.charCodeAt(this.getOffset());
        const result = c >= 97 && c <= 122;
        return reverse ? !result : result;
    }

    /** ASCII letters only. See readIdentifier() for Unicode letters. */
    isLetter(reverse) {
        const result = this.isBigLetter() || this.isSmallLetter();
        return reverse ? !result : result;
    }

    isWhiteSpace(reverse) {
        const result = Hemex.WhiteSpace.includes(this.text.charCodeAt(this.getOffset()));
        return reverse ? !result : result;
    }

    // ---------------------------------------------------------------- matching

    /** Is the given text at the cursor? Does not move. */
    lookAhead(text) {
        return this.text.startsWith(text, this.getOffset());
    }

    /** Is the given word at the cursor? Moves past it when next is true. */
    include(word, next) {
        if (!this.lookAhead(word)) return false;
        if (next) this.toChar(word.length);
        return true;
    }

    /**
     * The words that are at the cursor, or false.
     * When accept is true, moves past the longest of them.
     */
    includes(words, accept) {
        const found = words.filter(word => this.lookAhead(word));
        if (found.length === 0) return false;
        if (accept) this.toChar(Math.max(...found.map(word => word.length)));
        return found;
    }

    /** Moves past the given text, or throws with the line and column. */
    expect(text) {
        if (this.include(text, true)) return text;
        throw this.error(`Expected ${JSON.stringify(text)}`);
    }

    // ----------------------------------------------------------------- reading

    /** Reads while func(p, count) returns true. */
    readWhile(func, p) {
        const start = this.getOffset();
        let count = 0;
        while (!this.isEnd()) {
            const before = this.getOffset();
            // The predicate may move the cursor itself, so slice up to `before`.
            if (!func(p, count++)) return this.text.slice(start, before);
            this.nextChar();
        }
        return this.text.slice(start, this.getOffset());
    }

    /**
     * Reads up to a text, or until func(undefined, count) returns true.
     * The stop itself is not read. Without a stop, reads to the end.
     */
    readUntil(stop) {
        if (typeof stop === 'function') {
            return this.readWhile((p, count) => !stop.call(this, p, count));
        }
        const start = this.getOffset();
        const found = this.text.indexOf(stop, start);
        const end = found === -1 ? Math.max(start, this.length) : found;
        this.setOffset(end);
        return this.text.slice(start, end);
    }

    /** The rest of the line. Moves past the "\n" or "\r\n" that ends it. */
    getLine() {
        const start = this.getOffset();
        const newline = this.text.indexOf(Hemex.EOL, start);
        if (newline === -1) {
            this.setOffset(Math.max(start, this.length));
            return this.text.slice(start);
        }
        this.setOffset(newline + Hemex.EOL.length);
        const end = newline > start && this.text[newline - 1] === '\r' ? newline - 1 : newline;
        return this.text.slice(start, end);
    }

    readNumbers(reverse) {
        return this.readWhile(this.isNumber.bind(this), reverse);
    }

    readLetters(reverse) {
        return this.readWhile(this.isLetter.bind(this), reverse);
    }

    readWhiteSpace(reverse) {
        return this.readWhile(this.isWhiteSpace.bind(this), reverse);
    }

    /** Moves past white space and returns how many characters were skipped. */
    skipWhiteSpace() {
        const start = this.getOffset();
        let end = start;
        while (end < this.length && Hemex.WhiteSpace.includes(this.text.charCodeAt(end))) end++;
        this.setOffset(end);
        return end - start;
    }

    /**
     * The content between open and close, counting nested pairs.
     * The cursor must be at open; it ends up after the matching close.
     */
    readBetween(open, close) {
        if (!open || !close) throw new Error('readBetween needs a non-empty open and close');
        if (!this.lookAhead(open)) return false;
        const start = this.getOffset() + open.length;
        let depth = 1;
        let i = start;
        while (i < this.length) {
            // close is checked first, so that open === close (quotes) works.
            if (this.text.startsWith(close, i)) {
                if (--depth === 0) {
                    this.setOffset(i + close.length);
                    return this.text.slice(start, i);
                }
                i += close.length;
            } else if (this.text.startsWith(open, i)) {
                depth++;
                i += open.length;
            } else {
                i++;
            }
        }
        return false;
    }

    /** A single or double quoted string. Returns its decoded value. */
    readString() {
        const quote = this.getChar();
        if (quote !== '"' && quote !== "'") return false;
        let value = '';
        let i = this.getOffset() + 1;
        let chunk = i;
        while (i < this.length) {
            const c = this.text[i];
            if (c === quote) {
                value += this.text.slice(chunk, i);
                this.setOffset(i + 1);
                return value;
            }
            if (c === '\n' || c === '\r') return false;
            if (c !== '\\') {
                i++;
                continue;
            }
            ESCAPE.lastIndex = i;
            const match = ESCAPE.exec(this.text);
            if (!match) return false;
            const [, braced, unicode, hex, continuation, single] = match;
            value += this.text.slice(chunk, i);
            if (single !== undefined) {
                value += Object.hasOwn(SIMPLE_ESCAPES, single) ? SIMPLE_ESCAPES[single] : single;
            } else if (continuation === undefined) {
                const code = parseInt(braced || unicode || hex, 16);
                if (code > 0x10FFFF) return false;
                value += String.fromCodePoint(code);
            }
            i = chunk = ESCAPE.lastIndex;
        }
        return false;
    }

    /** A JavaScript-like identifier: Unicode letters, digits, "_" and "$". */
    readIdentifier() {
        return this.readRegex(IDENTIFIER);
    }

    /** The text matched by the pattern at the cursor. */
    readRegex(pattern) {
        const regex = sticky(pattern);
        regex.lastIndex = this.getOffset();
        const match = regex.exec(this.text);
        if (!match) return false;
        this.setOffset(this.getOffset() + match[0].length);
        return match[0];
    }

    /**
     * A number such as 12, -5, .5, 1.5e+3, 07, 0xE7 or 0b10.
     * Returns [source text, base] or false. Throws on a second dot.
     */
    readNumber() {
        const start = this.getOffset();
        NUMBER.lastIndex = start;
        const match = NUMBER.exec(this.text);
        if (!match) return false;
        const value = match[0];
        const end = start + value.length;
        let base = 10;
        if (/^[+-]?0[xX]/.test(value)) base = 16;
        else if (/^[+-]?0[bB]/.test(value)) base = 2;
        else if (/^[+-]?0[0-7]+$/.test(value)) base = 8;
        else if (value.includes('.') && !/[eE]/.test(value) && this.text[end] === '.') {
            throw new Error('Float number in Double dot');
        }
        this.setOffset(end);
        return [value, base];
    }

    // ------------------------------------------------------------------- loops

    /** Calls func for every character until it returns false. */
    each(func, p) {
        while (!this.isEnd()) {
            if (!func(p)) return;
            this.nextChar();
        }
    }

    /** Like each(), but func moves the cursor itself. */
    while(func, p) {
        while (!this.isEnd()) {
            if (!func(p)) return;
        }
    }

    // ------------------------------------------------------------- combinators

    /**
     * Runs func(this) in a new layer. If it returns false or throws, the cursor
     * goes back and the result is false. Any other result keeps the cursor.
     * After commit() a failure is thrown instead.
     */
    attempt(func) {
        return this._layer(() => func.call(this, this), result => result !== false, true);
    }

    /**
     * No going back: if the running attempt() (also inside oneOf, many,
     * separatedBy and tokenize) or give() fails after this, an error with
     * fatal: true is thrown through all of them.
     */
    commit() {
        const frame = this._frames[this._frames.length - 1];
        if (frame) frame.committed = true;
    }

    /**
     * Runs the functions one after another. Returns their results, or false
     * and goes back when one of them fails.
     */
    sequence(...funcs) {
        return this.attempt(() => {
            const results = [];
            for (const func of funcs) {
                const result = func.call(this, this);
                if (result === false) return false;
                results.push(result);
            }
            return results;
        });
    }

    /**
     * The result of func between the texts open and close, or false. Unlike
     * readBetween(), the content is read by func, so a close inside a string
     * does not end it.
     */
    between(open, func, close) {
        return this.attempt(() => {
            if (!this.include(open, true)) return false;
            const result = func.call(this, this);
            // expect() so that after commit() the error names what is missing.
            if (result !== false) this.expect(close);
            return result;
        });
    }

    /** The result of the first function that succeeds, or false. */
    oneOf(...funcs) {
        for (const func of funcs) {
            const result = this.attempt(func);
            if (result !== false) return result;
        }
        return false;
    }

    /** Repeats func while it succeeds and moves the cursor. Returns the results. */
    many(func) {
        const results = [];
        for (;;) {
            const before = this.getOffset();
            const result = this.attempt(func);
            if (result === false || this.getOffset() === before) return results;
            results.push(result);
        }
    }

    /** item (separator item)*. A trailing separator is not read. */
    separatedBy(item, separator) {
        const first = this.attempt(item);
        if (first === false) return [];
        const rest = this.many(() => {
            if (separator.call(this, this) === false) return false;
            const value = item.call(this, this);
            // Wrapped, so that many() sees the value only as data.
            return value === false ? false : { value };
        });
        return [first, ...rest.map(entry => entry.value)];
    }

    /**
     * Reads the rest of the text into [{ type, value, line, column }].
     * Each rule is { type, match, skip }; match is a text, a RegExp or a
     * function. The first rule that reads something wins.
     */
    tokenize(rules) {
        const tokens = [];
        const depth = this.offsetMap.length;
        this.beginPosition();
        try {
            while (!this.isEnd()) {
                tokens.push(...this._nextToken(rules));
            }
        } catch (error) {
            this._closeLayers(depth, false);
            throw error;
        }
        this._closeLayers(depth, true);
        return tokens;
    }

    _nextToken(rules) {
        const start = this.getOffset();
        const { line, column } = this.getLocation();
        for (const { type, match, skip } of rules) {
            const value = this.attempt(() => {
                let result;
                if (typeof match === 'function') result = match.call(this, this);
                else if (typeof match === 'string') result = this.include(match, true) ? match : false;
                else result = this.readRegex(match);
                // A rule that reads nothing does not match.
                if (result === false || this.getOffset() <= start) return false;
                if (result === true || result === undefined) return this.text.slice(start, this.getOffset());
                return result;
            });
            if (value !== false) return skip ? [] : [{ type, value, line, column }];
        }
        throw this.error(`Unexpected ${this._found()}`);
    }

    _found() {
        return this.isEnd() ? 'end of text' : JSON.stringify(this.getChar());
    }

    // Runs func in a new layer. accepts(result) says whether to keep the cursor.
    // A thrown error gives false when swallow is true, unless it is fatal.
    _layer(func, accepts, swallow) {
        const depth = this.offsetMap.length;
        const frame = { committed: false };
        this._frames.push(frame);
        this.beginPosition();
        let keep = false;
        try {
            const result = func();
            keep = accepts(result);
            if (!keep && frame.committed) throw this.error(`Unexpected ${this._found()}`);
            return result;
        } catch (thrown) {
            keep = false;
            let error = thrown;
            if (frame.committed) {
                if (typeof error !== 'object' || error === null) error = this.error(String(error));
                error.fatal = true;
            }
            if (error?.fatal || !swallow) throw error;
            return false;
        } finally {
            this._frames.pop();
            this._closeLayers(depth, keep);
        }
    }

    // Closes every layer above depth, keeping or dropping the current cursor.
    _closeLayers(depth, keep) {
        const offset = this.getOffset();
        this.offsetMap.length = depth;
        if (keep) this.setOffset(offset);
    }

    // ------------------------------------------------------------------ syntax

    /** Registers callback(hemex, result, ...args) under a name. */
    syntax(name, callback) {
        this.syntaxs.set(name, callback);
    }

    /**
     * Runs a registered callback in a new layer. A truthy return keeps the
     * cursor. Returns the value the callback passed to result().
     */
    give(name, ...args) {
        const callback = this.syntaxs.get(name);
        if (!callback) return undefined;
        let value;
        this._layer(() => callback(this, result => { value = result; }, ...args), Boolean, false);
        return value;
    }
}

Hemex.EOL = '\n';

/** Character codes treated as white space */
Hemex.WhiteSpace = [9, 10, 11, 12, 13, 32, 133, 160, 0x2028, 0x2029, 0xFEFF];

/** Alias of readWhile() */
Hemex.prototype.of = Hemex.prototype.readWhile;

// require('@saqut/hemex'), import Hemex from ... and import { Hemex } from ...
module.exports = Hemex;
module.exports.Hemex = Hemex;
module.exports.default = Hemex;
