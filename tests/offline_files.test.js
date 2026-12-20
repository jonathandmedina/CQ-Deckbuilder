/* Dec 19: offline-files.json (the files sw.js saves for offline play) must list every site file; a file missing from it isn't saved.
   When this fails, run: node tools/offline-files.js   (then commit offline-files.json) */
const{execFileSync}=require("child_process"),path=require("path");
try{const out=execFileSync(process.execPath,[path.join(__dirname,"..","tools","offline-files.js"),"--check"],{encoding:"utf8"});console.log(out.trim())}
catch(e){console.log((e.stdout||"")+(e.stderr||""));console.log("FAIL: offline-files.json is out of date. Run: node tools/offline-files.js");process.exit(1)}
