declare class Hemex {
    static EOL: string;
    /** Character codes treated as white space */
    static WhiteSpace: number[];
    static Hemex: typeof Hemex;
    static default: typeof Hemex;

    offset: number;
    offsetMap: number[];
    text: string;
    length: number;
    syntaxs: Map<string, Hemex.SyntaxCallback>;

    setText(text: string): void;
    getText(): string;

    beginPosition(): void;
    acceptPosition(): void;
    rejectPosition(): void;
    getOffset(): number;
    setOffset(n: number): number;
    getLastPosition(): number;
    setLastPosition(n: number): void;
    positionRange(): [number, number];
    getPositionRange(): string;
    getLocation(): Hemex.Location;

    getChar(n?: number): string;
    isChar(char: string): boolean;
    peek(n?: number): string;
    dump(n: number): string;
    isEnd(): boolean;
    nextChar(): void;
    toChar(n: number): void;

    isNumber(reverse?: unknown): boolean;
    isBigLetter(reverse?: unknown): boolean;
    isSmallLetter(reverse?: unknown): boolean;
    isLetter(reverse?: unknown): boolean;
    isWhiteSpace(reverse?: unknown): boolean;

    lookAhead(text: string): boolean;
    include(word: string, next?: boolean): boolean;
    includes(words: string[], accept?: boolean): string[] | false;
    expect<T extends string>(text: T): T;

    readWhile<P = undefined>(func: (p: P, count: number) => unknown, p?: P): string;
    of<P = undefined>(func: (p: P, count: number) => unknown, p?: P): string;
    readUntil(stop: string | ((p: undefined, count: number) => unknown)): string;
    getLine(): string;
    readNumbers(reverse?: unknown): string;
    readLetters(reverse?: unknown): string;
    readWhiteSpace(reverse?: unknown): string;
    skipWhiteSpace(): number;
    readBetween(open: string, close: string): string | false;
    readString(): string | false;
    readIdentifier(): string | false;
    readRegex(pattern: RegExp): string | false;
    readNumber(): [string, 2 | 8 | 10 | 16] | false;

    each<P = undefined>(func: (p: P) => unknown, p?: P): void;
    while<P = undefined>(func: (p: P) => unknown, p?: P): void;

    attempt<T>(func: (hmx: this) => T): T | false;
    commit(): void;
    sequence<T extends unknown[]>(...funcs: { [K in keyof T]: (hmx: this) => T[K] }): T | false;
    between<T>(open: string, func: (hmx: this) => T, close: string): T | false;
    oneOf<F extends Array<(hmx: this) => unknown>>(...funcs: F): ReturnType<F[number]> | false;
    many<T>(func: (hmx: this) => T): Array<Exclude<T, false>>;
    separatedBy<T>(item: (hmx: this) => T, separator: (hmx: this) => unknown): Array<Exclude<T, false>>;
    tokenize<K extends string = string, V = any>(rules: Hemex.Rule<K, V>[]): Hemex.Token<K, V>[];

    syntax(name: string, callback: Hemex.SyntaxCallback): void;
    give(name: string, ...args: any[]): any;
    error(message: string): Hemex.ParseError;
    throw(message: string): never;
}

declare namespace Hemex {
    interface ParseError extends Error {
        line: number;
        column: number;
        offset: number;
        /** Set when the error went through commit() */
        fatal?: boolean;
    }

    interface Location {
        line: number;
        column: number;
        offset: number;
    }

    interface Rule<K extends string = string, V = any> {
        type: K;
        match: string | RegExp | ((hmx: Hemex) => V);
        skip?: boolean;
    }

    interface Token<K extends string = string, V = any> {
        type: K;
        value: V;
        line: number;
        column: number;
    }

    type SyntaxCallback = (hmx: Hemex, result: (value: any) => void, ...args: any[]) => unknown;
}

export = Hemex;
