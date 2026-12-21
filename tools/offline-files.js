#!/usr/bin/env node
/* Dec 19: writes offline-files.json, the list of files the service worker (sw.js) saves on a player's device for offline play.
   It holds file names only, so editing a file doesn't change it: run it after adding, renaming or deleting a file the site uses
   (new art, sounds, scripts, rules pages):
     node tools/offline-files.js
   tests/offline_files.test.js fails when a site file is missing from the list (that file wouldn't be saved for offline play).

   Listed: index.html, config.js, manifest.webmanifest and everything under assets/, except the share images
   (assets/art/social, only used by link previews) and the old Retro theme stylesheet (not loaded).
   How sw.js keeps the saved copies current: code (.html .js .css .md .json) is fetched fresh on every sync; images and sounds are
   downloaded once and replaced whenever the page loads a newer version online (a changed ?v= on its address). */
"use strict";
const fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const OUT=path.join(ROOT,"offline-files.json");
const TOP=["index.html","config.js","manifest.webmanifest"];
const SKIP=[/^assets\/art\/social\//,/^assets\/retro\.css$/];

function walk(dir,out){
  for(const e of fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true})){
    if(e.name.startsWith("."))continue;
    const rel=dir+"/"+e.name;
    if(e.isDirectory())walk(rel,out);else if(e.isFile())out.push(rel);
  }
  return out;
}
function build(){return TOP.concat(walk("assets",[])).filter(f=>!SKIP.some(r=>r.test(f))).sort()}
const text=files=>'{"v":1,"files":[\n'+files.map(f=>JSON.stringify(f)).join(",\n")+"\n]}\n";

if(require.main===module){
  const files=build();
  if(process.argv.includes("--check")){
    let old=[];try{old=JSON.parse(fs.readFileSync(OUT,"utf8")).files}catch(e){}
    const have=new Set(old),missing=files.filter(f=>!have.has(f)),gone=old.filter(f=>!files.includes(f));
    if(gone.length)console.log(`note: ${gone.length} listed file(s) no longer exist (harmless; run node tools/offline-files.js to tidy): ${gone.slice(0,5).join(", ")}`);
    if(missing.length){console.log(`offline-files.json is missing ${missing.length} site file(s): ${missing.slice(0,8).join(", ")}${missing.length>8?", …":""}`);
      console.log("Run: node tools/offline-files.js");process.exit(1)}
    console.log(`offline-files.json lists every site file (${files.length})`);process.exit(0);
  }
  fs.writeFileSync(OUT,text(files));
  console.log(`Wrote offline-files.json: ${files.length} files`);
}
module.exports={build};
