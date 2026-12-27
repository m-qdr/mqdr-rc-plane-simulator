'use strict';
// Deploy only game runtime assets, never the entire working tree.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, '_site'));
const files = ['index.html', 'style.css', 'game.js', 'renderer.js', 'sound.js', 'app.js'];

assert.notEqual(out, root, 'Output cannot be the repository root');
assert.ok(!fs.existsSync(out), 'Use a new empty output directory');
for (const name of files) {
  const src = path.join(root, name);
  assert.ok(fs.lstatSync(src).isFile(), 'Expected regular file: ' + name);
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const match of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
  const url = match[1];
  if (/^(?:#|data:)/i.test(url)) continue;
  assert.ok(files.includes(url), 'Unexpected or non-relative runtime asset: ' + url);
}
fs.mkdirSync(out, { recursive: false });
for (const name of files) fs.copyFileSync(path.join(root, name), path.join(out, name));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
// macOS on exFAT may create an AppleDouble companion for each copied asset.
// This is a new generated directory; remove only known generated companions.
for (const name of [...files, '.nojekyll']) {
  const sidecar = path.join(out, '._' + name);
  if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
}
assert.deepEqual(fs.readdirSync(out).sort(), [...files, '.nojekyll'].sort());
console.log('Pages artifact: ' + files.join(', ') + ', .nojekyll');
