'use strict';
// Build classic scripts independently to preserve their shared browser globals.
// Only the explicitly listed runtime assets can be published.
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
const {transformSync} = require('esbuild');

require('./sync-changelog.cjs')();
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist'));
const files = ['index.html', 'style.css', 'game.js', 'renderer.js', 'sound.js', 'app.js'];
const assets = files.slice(1);
const expected = new Set([...files, '.nojekyll']);
assert.equal(path.dirname(out), root, 'Output must be a dedicated directory directly under the project');
assert.ok(!['src','tests','assets','scripts','comparisons','node_modules','.git','.github'].includes(path.basename(out)), 'Refusing to overwrite project files');
if (fs.existsSync(out)) {
  assert.ok(fs.lstatSync(out).isDirectory(), 'Expected a regular output directory');
  for (const name of fs.readdirSync(out)) {
    assert.ok(expected.has(name) || name.startsWith('._') && expected.has(name.slice(2)), 'Unexpected output file: '+name);
    assert.ok(fs.lstatSync(path.join(out,name)).isFile(), 'Unexpected output file type: '+name);
  }
}
const htmlPath = path.join(root, 'index.html');
assert.ok(fs.lstatSync(htmlPath).isFile());
const html = fs.readFileSync(htmlPath, 'utf8');
for (const match of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
  const url = match[1];
  if (/^(?:#|data:)/i.test(url)) continue;
  if (match[0].startsWith('href=') && url === 'https://github.com/m-qdr/mqdr-rc-plane-simulator') continue;
  assert.ok(assets.includes(url.replace(/^src\//,'')) && url.startsWith('src/'), 'Unexpected runtime asset: '+url);
}
let page = html, before=0, after=0;
const outputs = new Map();
for (const name of assets) {
  const src = path.join(root, 'src', name);
  assert.ok(fs.lstatSync(src).isFile(), 'Expected regular file: '+name);
  const original = fs.readFileSync(src,'utf8');
  const {code} = transformSync(original, {loader:name.endsWith('.css')?'css':'js', minify:true, charset:'utf8', legalComments:'inline'});
  const bytes = Buffer.from(code);
  const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  page = page.replaceAll('"src/'+name+'"', '"'+name+'?v='+revision+'"');
  assert.ok(page.includes('"'+name+'?v='+revision+'"'), 'Missing revision for '+name);
  outputs.set(name,bytes);before+=Buffer.byteLength(original);after+=bytes.length;
}
outputs.set('index.html',page);outputs.set('.nojekyll','');
fs.mkdirSync(out,{recursive:true});
for (const [name,bytes] of outputs) fs.writeFileSync(path.join(out,name),bytes);
// exFAT metadata may create AppleDouble companions for generated files.
for (const name of expected) {
  const sidecar=path.join(out,'._'+name);
  if(fs.existsSync(sidecar))fs.unlinkSync(sidecar);
}
assert.deepEqual(fs.readdirSync(out).sort(),[...expected].sort());
console.log(`Pages artifact: ${assets.join(', ')}, index.html, .nojekyll`);
console.log(`JS/CSS: ${before} → ${after} bytes (${((1-after/before)*100).toFixed(1)}% smaller)`);
