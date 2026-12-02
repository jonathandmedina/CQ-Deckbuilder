/* Dec 2: updating the Play board in place. The board used to be thrown away and drawn again after every change
   (root.innerHTML = the whole board), which cut off any animation running on a tile and changed every number at once.
   The board's HTML is still built the same way; this compares that fresh copy with what is on screen and changes only
   what differs: a text, a class, an attribute, a tile that came or went. A Hero, summon, item or hand card keeps its
   element from one draw to the next, so its animation carries on while its numbers change.
   How elements are matched, among the children of one parent:
   - a tile with a uid (data-u) is matched by it, wherever it now sits (with data-pa and data-f, so a Hero's three stat
     squares are three different things);
   - anything else is matched in order, when it is the same kind of thing: the same tag and first class and, for
     anything you can press (data-pa), exactly the same data-* values. A button is therefore never rewritten into a
     different button: a press that began on one action can't finish on another. It is removed and a new one put in.
   An element that matches nothing in the new board is removed; one that is new is put in (taken from the fresh copy).
   CQMorph.morph(from, to, opts): makes from's children the same as to's (to is used up). opts, all optional:
     keep   a Set of class names the page puts on board elements by itself (drag marks, hover marks): left as they are;
     attr   (el, name, value-or-null) -> false to leave that attribute alone (a size the layout code set on it);
     skip   (node) -> true for something inside the board that is not part of it: never touched, never matched;
     leave  (el) -> true when the caller takes over removing el (its exit animation): it stays, and is skipped from then on;
     enter  (node) called for each new node put in (the top of what was added, not everything inside it).
   It reads and writes plain DOM only, so tests/play_morph.test.js runs it in Node against a stand-in page. */
"use strict";
(function(G){
  const at=(n,k)=>n.getAttribute(k);
  function run(from,to,o){
    const KEEP=o.keep||null,sigs=new Map();
    const skip=n=>!!(n.__gone||(o.skip&&o.skip(n)));
    const key=n=>{if(n.nodeType!==1)return null;const u=at(n,"data-u");return u==null||u===""?null:n.nodeName+"|"+u+"|"+(at(n,"data-pa")||"")+"|"+(at(n,"data-f")||"")};
    function sig(n){let s=sigs.get(n);if(s!==undefined)return s;
      if(n.nodeType!==1)s="#"+n.nodeType;
      else{const c=(at(n,"class")||"").split(" ");s=n.nodeName+"."+((KEEP?c.find(x=>x&&!KEEP.has(x)):c[0])||"")+"~"+(at(n,"data-fx")||"");
        if(n.hasAttribute("data-pa")){const a=n.attributes,d=[];for(let i=0;i<a.length;i++)if(a[i].name.slice(0,5)==="data-"&&a[i].name!=="data-pn")d.push(a[i].name+"="+a[i].value);s+="!"+d.sort().join("&")}}
      sigs.set(n,s);return s}
    /* the class the element should end up with: the new board's, plus any kept class it is wearing now */
    function klass(el,v){if(!KEEP)return v;const have=at(el,"class");if(!have)return v;const w=" "+v+" ";let out=v;
      have.split(" ").forEach(c=>{if(c&&KEEP.has(c)&&w.indexOf(" "+c+" ")<0)out+=(out?" ":"")+c});return out}
    const may=(el,n,v)=>!o.attr||o.attr(el,n,v)!==false;
    function sync(el,w){
      if(el.nodeType!==1){if(el.nodeValue!==w.nodeValue)el.nodeValue=w.nodeValue;return}
      if(typeof el.isEqualNode==="function"&&el.isEqualNode(w))return; /* nothing below here changed */
      const wa=w.attributes,nn=el.nodeName,field=nn==="INPUT"||nn==="TEXTAREA"||nn==="OPTION";let val=false,chk=false,sel=false;
      for(let i=0;i<wa.length;i++){const n=wa[i].name;let v=wa[i].value;if(n==="class")v=klass(el,v);
        if(at(el,n)!==v&&may(el,n,v)){el.setAttribute(n,v);if(n==="value")val=true;else if(n==="checked")chk=true;else if(n==="selected")sel=true}}
      const ea=el.attributes;for(let i=ea.length-1;i>=0;i--){const n=ea[i].name;if(w.hasAttribute(n))continue;
        if(n==="class"){const v=klass(el,"");if(v){if(ea[i].value!==v&&may(el,n,v))el.setAttribute(n,v);continue}}
        if(may(el,n,null)){el.removeAttribute(n);if(n==="checked")chk=true;else if(n==="selected")sel=true}}
      /* a field shows what was typed or chosen, not its attribute: it follows the board only when the board's own value changed, and never while it has the focus */
      if(field&&(val||chk||sel)){const doc=el.ownerDocument,busy=!!(doc&&doc.activeElement===el);
        if(val&&!busy&&nn!=="OPTION")el.value=w.hasAttribute("value")?at(w,"value"):"";if(chk)el.checked=w.hasAttribute("checked");if(sel)el.selected=w.hasAttribute("selected")}
      kids(el,w)}
    function move(p,n,ref){if(typeof p.moveBefore==="function"){try{p.moveBefore(n,ref);return}catch(e){}}p.insertBefore(n,ref)} /* moveBefore (where the browser has it) keeps a moved tile's animation running */
    function kids(from,to){
      const want=[];for(let c=to.firstChild;c;c=c.nextSibling)want.push(c);
      const olds=new Map(),wk=new Set(),need=new Map();
      for(let c=from.firstChild;c;c=c.nextSibling){if(skip(c))continue;const k=key(c);if(k!=null&&!olds.has(k))olds.set(k,c)}
      want.forEach(w=>{const k=key(w);if(k!=null)wk.add(k);else{const s=sig(w);need.set(s,(need.get(s)||0)+1)}});
      const drop=n=>{if(n.nodeType===1&&o.leave&&o.leave(n)===true){n.__gone=true;return}from.removeChild(n)};
      let cur=from.firstChild;
      for(let i=0;i<want.length;i++){const w=want[i],k=key(w),ws=k==null?sig(w):null;let m=null;
        if(k!=null){m=olds.get(k)||null;if(m)olds.delete(k)}else need.set(ws,need.get(ws)-1);
        /* step over what is not ours, and clear away what the new board no longer has, until we reach something to keep */
        while(cur&&cur!==m){if(skip(cur)){cur=cur.nextSibling;continue}const ck=key(cur);
          if(ck!=null){if(olds.get(ck)===cur&&wk.has(ck))break} /* a tile that is matched further on */
          else if((k==null&&sig(cur)===ws)||(need.get(sig(cur))||0)>0)break; /* this one, or one that is wanted further on */
          const nx=cur.nextSibling;drop(cur);cur=nx}
        if(k==null&&cur&&key(cur)==null&&sig(cur)===ws)m=cur;
        if(m){if(m===cur)cur=cur.nextSibling;else move(from,m,cur);sync(m,w)}
        else{from.insertBefore(w,cur);if(o.enter)o.enter(w)}}
      while(cur){const nx=cur.nextSibling;if(!skip(cur))drop(cur);cur=nx}}
    kids(from,to)}
  G.CQMorph={morph(from,to,opts){run(from,to,opts||{})}};
})(typeof window!=="undefined"?window:globalThis);
