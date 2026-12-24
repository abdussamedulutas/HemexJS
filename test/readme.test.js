'use strict';
// Runs every JavaScript example of the README as it is written there.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Hemex = require('../Hemex.js');

const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
const examples = [...readme.matchAll(/^```(?:js|javascript)\r?\n([\s\S]*?)^```/gm)].map(match => match[1]);
const load = name => (name === '@saqut/hemex' ? Hemex : require(name));

test('the README has its three examples', () => {
    assert.strictEqual(examples.length, 3);
});

examples.forEach((code, i) => {
    test(`README example ${i + 1}`, () => {
        new Function('require', code)(load);
    });
});
