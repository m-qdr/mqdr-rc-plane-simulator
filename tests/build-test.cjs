'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process'),{gzipSync}=require('node:zlib');
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist');
const files=['index.html','game.js','renderer.js','sound.js','app.js','style.css','.nojekyll'];
assert.deepEqual(fs.readdirSync(dist).sort(),[...files].sort());
const html=fs.readFileSync(path.join(dist,'index.html'),'utf8');
const read=name=>fs.readFileSync(path.join(dist,name));
const snapshot=()=>files.map(name=>createHash('sha256').update(read(name)).digest('hex'));
let sourceSize=0,buildSize=0,gzipSource=0,gzipBuild=0;
for(const name of files.slice(1,-1)){
 const raw=fs.readFileSync(path.join(root,'src',name)),min=read(name);
 assert.ok(min.length<raw.length,name+' must be smaller');
 assert.ok(html.includes('"'+name+'?v='+createHash('sha256').update(min).digest('hex').slice(0,16)+'"'),name+' cache key');
 if(name.endsWith('.js'))execFileSync(process.execPath,['--check',path.join(dist,name)]);
 sourceSize+=raw.length;buildSize+=min.length;gzipSource+=gzipSync(raw).length;gzipBuild+=gzipSync(min).length;
}
const before=snapshot();
execFileSync(process.execPath,[path.join(root,'scripts/build-pages.cjs')],{cwd:root});
assert.deepEqual(snapshot(),before,'deterministic rebuild');
assert.equal(require('../package.json').version,html.match(/<button id="version"[^>]*>v([^<]+)</)[1]);
console.log(`PASS: allowlist, hashes, minified syntax, repeatable build, version; JS/CSS ${sourceSize} → ${buildSize} B, gzip ${gzipSource} → ${gzipBuild} B`);
