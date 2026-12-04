#!/usr/bin/env node
'use strict';

/**
 * Print the CHANGELOG.md section for a given version, for use as GitHub
 * Release notes. Usage:
 *
 *   node scripts/changelog-section.js 1.4.0
 *   node scripts/changelog-section.js v1.4.0   (the leading v is stripped)
 *
 * Finds the "## [1.4.0] ..." heading and prints everything up to the next
 * "## [" heading. If the version isn't found, prints a short fallback so the
 * release still gets sensible notes.
 */

const fs = require('fs');
const path = require('path');

const raw = (process.argv[2] || '').trim();
const version = raw.replace(/^v/i, '');
if (!version) {
  console.error('Usage: node scripts/changelog-section.js <version>');
  process.exit(1);
}

const file = path.join(__dirname, '..', 'CHANGELOG.md');
let text = '';
try {
  text = fs.readFileSync(file, 'utf8');
} catch (_) {
  console.log(`Release ${version}.`);
  process.exit(0);
}

const lines = text.split(/\r?\n/);
// match "## [1.4.0]" optionally followed by " - date"
const startRe = new RegExp('^##\\s*\\[' + version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]');
const nextRe = /^##\s*\[/;

let start = -1;
for (let i = 0; i < lines.length; i++) {
  if (startRe.test(lines[i])) { start = i; break; }
}

if (start === -1) {
  console.log(`Release ${version}.\n\nSee CHANGELOG.md for details.`);
  process.exit(0);
}

const out = [];
for (let i = start + 1; i < lines.length; i++) {
  if (nextRe.test(lines[i])) break;
  out.push(lines[i]);
}

// trim leading/trailing blank lines
while (out.length && out[0].trim() === '') out.shift();
while (out.length && out[out.length - 1].trim() === '') out.pop();

console.log(out.join('\n'));
