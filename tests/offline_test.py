"""Browser check for offline play (Dec 19, 2026). Run: python3 tests/offline_test.py
Serves the repo locally with a fake account server (config.js and assets/vendor/supabase.js are swapped as they're served, so
nothing reaches the real Supabase project) and the service worker on. Then:
  online:  first visit saves every listed file (one sound format), the signed-in player's decks and Set access are kept on the device;
  offline: the page reloads from the saved copy with its own fonts, the player stays signed in with their decks and access, an AI game
           runs on the Arena board with every image showing, the conceded game's result and log wait on the device, a deck save
           waits too, and a sound file answers a byte-range request;
  online again: the waiting deck save, result and log reach the (fake) server.
Needs Python 3.9+ and Playwright (pip install playwright; playwright install chromium)."""
import functools, http.server, json, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = b'window.CQ_CONFIG={supabaseUrl:"https://fakeref.supabase.co",supabaseAnonKey:"fake-anon-key"};'
# a fake Supabase client: data lives in localStorage "__fakedb"; with no connection every call fails the way supabase-js does,
# and getSession reports no session (an expired sign-in that can't refresh) while the saved one stays in sb-fakeref-auth-token
FAKE_SB = r"""window.supabase={createClient(){
 const KEY="sb-fakeref-auth-token",NET={message:"TypeError: Failed to fetch"},off=()=>!navigator.onLine;
 const user={id:"u1",email:"tester@x",user_metadata:{display_name:"Tester"},identities:[]};
 const db=()=>JSON.parse(localStorage.getItem("__fakedb")||"null")||{decks:[],deck_results:[],game_logs:[]};
 const put=d=>localStorage.setItem("__fakedb",JSON.stringify(d));
 if(!localStorage.getItem(KEY))localStorage.setItem(KEY,JSON.stringify({access_token:"a",refresh_token:"r",expires_at:1,user}));
 const sess=()=>off()?null:JSON.parse(localStorage.getItem(KEY)||"null");
 const auth={getSession:async()=>off()?{data:{session:null},error:NET}:{data:{session:sess()},error:null},
  onAuthStateChange(cb){setTimeout(()=>cb("INITIAL_SESSION",sess()),0);return{data:{subscription:{unsubscribe(){}}}}},
  signOut:async()=>{localStorage.removeItem(KEY);return{error:null}},getUser:async()=>({data:{user},error:null}),updateUser:async()=>({data:{user},error:null})};
 function from(table){const st={op:"select",f:[],rows:null};
  const b={select(){return b},eq(c,v){st.f.push([c,v]);return b},in(c,v){st.f.push([c,v,1]);return b},order(){return b},limit(){return b},gt(){return b},single(){return b},maybeSingle(){return b},
   insert(r){st.op="insert";st.rows=[].concat(r);return b},upsert(r){st.op="upsert";st.rows=[].concat(r);return b},delete(){st.op="delete";return b},update(r){st.op="update";return b},
   then(ok,bad){return Promise.resolve(run()).then(ok,bad)}};
  function run(){if(off())return{data:null,error:NET};const d=db();d[table]=d[table]||[];let res=[];const m=r=>st.f.every(([c,v,i])=>i?v.includes(r[c]):r[c]===v);
   if(st.op==="select")res=d[table].filter(m);
   if(st.op==="insert"){d[table].push(...st.rows);res=st.rows}
   if(st.op==="upsert")for(const r of st.rows){const i=d[table].findIndex(x=>x.id===r.id);if(i>=0)d[table][i]=Object.assign(d[table][i],r);else d[table].push(r);res.push(r)}
   if(st.op==="delete")d[table]=d[table].filter(r=>!m(r));
   put(d);return{data:res,error:null}}
  return b}
 return{auth,from,rpc:async n=>off()?{data:null,error:NET}:{data:n==="my_access"?{admin:false,set2:true,set3:true,trials:true}:null,error:null},
  channel:()=>({on(){return this},subscribe(){return this},send(){},track(){},untrack(){},presenceState(){return{}}}),removeChannel(){},
  functions:{invoke:async()=>({data:null,error:NET})}}}};"""
SERVER_DECK = {"id": "d-server", "user_id": "u1", "name": "Server Deck", "heroes": [], "cards": {}, "updated_at": "2026-12-01T00:00:00Z"}

def serve(port=0):
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            p = self.path.split("?")[0]
            body = CONFIG if p == "/config.js" else FAKE_SB.encode() if p == "/assets/vendor/supabase.js" else None
            if body is None: return super().do_GET()
            self.send_response(200); self.send_header("Content-Type", "application/javascript"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(("127.0.0.1", port), functools.partial(Q, directory=ROOT))
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, s.server_address[1]

def main():
    srv, port = serve(); base = f"http://127.0.0.1:{port}"; fails = []; n = 0
    def check(cond, msg):
        nonlocal n; n += 1
        if not cond: fails.append(msg); print("  fail:", msg)
    listed = json.load(open(os.path.join(ROOT, "offline-files.json")))["files"]
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True)
        outside = []
        def route(r):
            if not r.request.url.startswith(base): outside.append(r.request.url); return r.abort()
            return r.continue_()
        ctx.route("**/*", route)
        ctx.add_init_script("""try{if(!localStorage.getItem('__init')){localStorage.setItem('__init','1');
          for(const[k,v]of[['cq.seenDiscord','1'],['cq.joinAsked','1'],['cq.seen.blog1','1'],['cq.play.tablet','on'],['cq.play.snd','off'],['cq.sound','false'],['cq.fx','off'],['cq.play.layout','arena']])localStorage.setItem(k,v);
          localStorage.setItem('__fakedb',JSON.stringify({decks:[%s],deck_results:[],game_logs:[]}))}}catch(e){}""" % json.dumps(SERVER_DECK))
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errs.append(m.text))

        # ---------- online: first visit ----------
        pg.goto(base + "/index.html#play")
        t0 = time.time()
        while time.time() - t0 < 180:
            st = pg.evaluate("window.CQOffline&&CQOffline.state().state")
            if st in ("ready", "partial"): break
            pg.wait_for_timeout(500)
        st = pg.evaluate("CQOffline.state()")
        print(f"  first save: {st.get('state')} in {time.time()-t0:.0f}s, {st.get('files')} files")
        check(st.get("state") == "ready", f"first save ended as {st}")
        keys = pg.evaluate("caches.open('riverstead-offline-v1').then(c=>c.keys()).then(k=>k.map(r=>new URL(r.url).pathname.slice(1)))")
        want = [f for f in listed if not f.endswith(".mp3")]
        missing = [f for f in want if f not in keys]
        check(not missing, f"{len(missing)} listed files not saved: {missing[:5]}")
        check(not [k for k in keys if k.endswith(".mp3")], "saved .mp3 files in a browser that plays .ogg")
        check(pg.evaluate("S.uid==='u1'&&!S.offAuth&&S.decks.some(d=>d.name==='Server Deck')"), "online: signed-in decks didn't load")
        check(pg.evaluate("(JSON.parse(localStorage.getItem('cq.acctdecks.u1')||'[]')).some(d=>d.name==='Server Deck')"), "online: decks not kept on the device")
        check(pg.evaluate("(JSON.parse(localStorage.getItem('cq.access.u1')||'{}')).set2===true"), "online: Set access not kept on the device")
        check(pg.evaluate("!!document.getElementById('pl-offline-st')&&/Saved on this device/.test(document.getElementById('pl-offline-st').textContent)"), "Play lobby doesn't say the site is saved")
        check(not outside, f"requests to other sites: {outside[:4]}")

        # ---------- offline ----------
        # the server stops too: Playwright's offline switch doesn't cover the service worker's own requests
        ctx.set_offline(True); srv.shutdown(); srv.server_close()
        # the connection drops mid-visit (signed in for real, no reload): a deck save waits on the device
        pg.wait_for_timeout(300)
        where = pg.evaluate("persistDeck({id:'d-mid',name:'Mid Deck',heroes:[],cards:{}})")
        check(where == "pending" and not pg.evaluate("S.offAuth"), f"connection lost mid-visit: deck save returned {where!r}, expected 'pending'")
        pg.reload(); pg.wait_for_timeout(2500)
        check(pg.evaluate("!!document.querySelector('#view')&&typeof CQPlay==='object'"), "offline: the page didn't load from the saved copy")
        fonts = pg.evaluate("""Promise.all(['400 16px "Alegreya Sans"','700 20px "Alegreya SC"','400 16px "EB Garamond"'].map(f=>document.fonts.load(f).then(r=>r.length).catch(()=>0)))""")
        check(all(x > 0 for x in fonts), f"offline: fonts didn't load from the saved copy {fonts}")
        check(pg.evaluate("S.uid==='u1'&&S.offAuth===true"), "offline: not signed in from the saved session")
        check(pg.evaluate("S.decks.some(d=>d.name==='Server Deck')"), "offline: decks saved on the device not shown")
        check(pg.evaluate("S.access.set2===true&&S.access.trials===true"), "offline: Set 2 / Trials access lost")
        check(pg.evaluate("document.documentElement.classList.contains('is-offline')"), "offline: page not marked offline")
        check(pg.evaluate("/You're offline. Online rooms need a connection/.test(document.body.innerText)&&!document.querySelector('[data-pa=host]')"), "offline: the lobby still offers online rooms")
        pg.evaluate("document.querySelectorAll('#layer .modal').forEach(m=>m.remove())")
        pg.evaluate("document.querySelector('[data-pa=start-ai]').click()"); pg.wait_for_timeout(1500)
        check(pg.evaluate("!!document.querySelector('#play-root.pl-arena .pl-game.ar')"), "offline: Arena board not drawn")
        broken = pg.evaluate("[...document.querySelectorAll('#play-root img')].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.getAttribute('src'))")
        check(not broken, f"offline: {len(broken)} board images didn't load: {broken[:4]}")
        check(pg.evaluate("[...document.fonts].some(f=>f.status==='loaded'&&/Alegreya|Garamond/.test(f.family))"), "offline: no site font in use")
        pg.evaluate("CQPlay._send({type:'concede'})"); pg.wait_for_timeout(1500)
        box = pg.evaluate("CQOutbox.list().map(x=>x.k)")
        check("result" in box and "log" in box, f"offline: conceded game's result/log not kept on the device ({box})")
        where = pg.evaluate("persistDeck({id:'d-offline',name:'Offline Deck',heroes:[],cards:{}})")
        check(where == "pending", f"offline: deck save returned {where!r}, expected 'pending'")
        check(pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('cq.acctpend.u1')||'{\"up\":{}}').up).includes('d-offline')"), "offline: deck save not waiting on the device")
        rng = pg.evaluate("""(async()=>{const f=(await caches.open('riverstead-offline-v1').then(c=>c.keys())).map(r=>r.url).find(u=>u.endsWith('.ogg'));
          const r=await fetch(f,{headers:{Range:'bytes=10-109'}});return[r.status,(await r.arrayBuffer()).byteLength,r.headers.get('content-range')]})()""")
        check(rng[0] == 206 and rng[1] == 100, f"offline: sound byte range answered {rng}")
        check(not outside, f"requests to other sites: {outside[:4]}")

        # ---------- online again ----------
        srv, _ = serve(port); ctx.set_offline(False); pg.evaluate("dispatchEvent(new Event('online'))"); pg.wait_for_timeout(3000)
        dbs = pg.evaluate("JSON.parse(localStorage.getItem('__fakedb'))")
        check(all(any(d["id"] == i for d in dbs["decks"]) for i in ("d-offline", "d-mid")), "back online: the offline deck saves didn't reach the account")
        check(len(dbs["deck_results"]) == 1 and dbs["deck_results"][0]["user_id"] == "u1", f"back online: result not recorded once for the account ({len(dbs['deck_results'])})")
        check(len(dbs["game_logs"]) == 1, f"back online: game log not sent once ({len(dbs['game_logs'])})")
        check(pg.evaluate("!S.offAuth&&!localStorage.getItem('cq.acctpend.u1')&&CQOutbox.list().length===0"), "back online: something still waiting")
        real = [e for e in errs if "Failed to load resource" not in e and "net::ERR_INTERNET_DISCONNECTED" not in e]
        check(not real, f"page errors: {real[:4]}")
        b.close()
    srv.shutdown()
    if fails: print(f"FAIL offline ({len(fails)} of {n} checks)"); [print("  -", f) for f in fails]; sys.exit(1)
    print(f"PASS offline ({n} checks)")

if __name__ == "__main__": main()
