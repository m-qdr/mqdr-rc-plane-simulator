'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'..');
const htmlPath = path.join(root,'index.html');
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function sync(write=false){
  const source = fs.readFileSync(path.join(root,'CHANGELOG.md'),'utf8').trim().replaceAll('\r\n','\n');
  const [title,...sections] = source.split(/^## /m);
  assert.ok(title.startsWith('# ') && sections.length);
  let previous = Infinity;
  const markup = sections.map(section=>{
    const [version,...items] = section.trim().split('\n');
    assert.match(version,/^v\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/);
    const [major,minor,patch=0] = version.slice(1).split('.').map(Number);
    const rank = major*1000000+minor*1000+patch;
    assert.ok(rank<previous && items.length,'Expected newest release first and at least one item');
    previous=rank;
    const list=items.map(item=>{
      assert.match(item,/^- .+/);
      return '<li>'+escape(item.slice(2))+'</li>';
    });
    return '<section><h3>'+version+'</h3><ul>'+list.join('')+'</ul></section>';
  });
  const latest = sections[0].split('\n')[0];
  const html = fs.readFileSync(htmlPath,'utf8');
  const button = /(<button id="version"[^>]*>)[^<]*(<\/button>)/;
  const block = /<!-- releases -->[\s\S]*?<!-- end releases -->/;
  assert.match(html,button);assert.match(html,block);
  const updated=html.replace(button,(_,open,close)=>open+latest+close)
    .replace(block,()=>['<!-- releases -->',...markup,'<!-- end releases -->'].join('\n'));
  if(write)fs.writeFileSync(htmlPath,updated);
  else if(html!==updated)throw Error('Run node scripts/sync-changelog.cjs --write and commit index.html');
}
module.exports=sync;
if(require.main===module)sync(process.argv.includes('--write'));
