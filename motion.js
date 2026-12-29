// One motion system for the whole page. Timings and curves live in motion.css.
// Rule: nothing moves on its own. Motion only answers a tap, a drag or a scroll, and shows what changed.
window.Motion=(()=>{
'use strict';
const root=document.documentElement;
const still=matchMedia('(prefers-reduced-motion: reduce)');
// Each kind of movement can be turned off by name: <html data-still="cards rows">. The change then happens at once.
// Names: cards, rows, steps, coast, view, photo.
const off=name=>still.matches||(root.dataset.still||'').split(' ').includes(name);
const token=name=>getComputedStyle(root).getPropertyValue(name).trim();
const time=name=>{const v=token(name);return parseFloat(v)*(v.endsWith('ms')?1:1000)};
const fast=time('--fast'),base=time('--base'),move=time('--move');
const enter=token('--enter'),leave=token('--leave'),glide=token('--glide');

// Heavy work (building a 3D model) waits for this, so it never stutters a movement.
let busyUntil=0;
const busy=ms=>{busyUntil=Math.max(busyUntil,performance.now()+ms+50)};
async function idle(){
  while(performance.now()<busyUntil)await new Promise(done=>setTimeout(done,busyUntil-performance.now()));
}

// Lock page scroll without the page shifting sideways when the scrollbar goes.
let locks=0;
function lock(on){
  locks+=on?1:-1;
  if(locks!==(on?1:0))return;
  const gap=innerWidth-root.clientWidth;
  root.style.overflow=on?'hidden':'';
  root.style.paddingRight=on&&gap?gap+'px':'';
}

// --- Project cards ---------------------------------------------------------
// The page jumps to its final layout and scroll position at once, then every piece is
// moved back to where it was and glides home on one clock. The browser only has to slide
// finished pictures, and the card, its neighbours and the scroll can't disagree.
let flight=null;
const lines=el=>Math.round(el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight));
function land(){
  const f=flight;
  if(!f)return;
  flight=null;
  for(const a of f.animations)a.cancel();
  for(const {header,panel,thumb,open} of f.cards){
    header.parentElement.style.height='';
    thumb.classList.remove('leaving');thumb.style.cssText='';
    panel.classList.remove('leaving');panel.style.top='';
    panel.hidden=!open;
  }
}
// change() flips the state. settle() puts the page at its final scroll position.
function cards(items,open,change,settle){
  const flow=[...document.querySelectorAll('.grid-head,.ihd,.it,#about,#contact')];
  const before=new Map(flow.map(el=>[el,el.getBoundingClientRect().top]));
  const progress=flight?flight.clock.effect.getComputedTiming().progress??1:1;
  const last=new Map(flight?.cards.map(c=>[c.item,c])||[]);
  const list=items.map(item=>{
    const header=item.querySelector('.ib'),panel=item.querySelector('.ip'),thumb=header.querySelector('.th');
    const title=header.querySelector('span');
    const old=last.get(item);
    return {item,header,panel,thumb,title,open,
      height:header.getBoundingClientRect().height,
      shown:old?old.shown+(old.end-old.shown)*progress:panel.hidden?0:panel.getBoundingClientRect().height,
      opacity:panel.hidden?0:+getComputedStyle(panel).opacity,
      font:parseFloat(getComputedStyle(title).fontSize)*(title.getBoundingClientRect().width/title.offsetWidth||1),
      rows:Math.round(title.offsetHeight/parseFloat(getComputedStyle(title).lineHeight)),
      pieces:[title,header.querySelector('em'),header.querySelector('.pm')].map(el=>[el,el.getBoundingClientRect()]),
      picture:thumb.offsetWidth?{box:[thumb.offsetLeft,thumb.offsetTop,thumb.offsetWidth,thumb.offsetHeight],
        opacity:+getComputedStyle(thumb).opacity}:null};
  });
  land();
  for(const c of list){
    change(c.item);
    c.panel.hidden=false;
    c.final=c.header.getBoundingClientRect().height;
    if(open)c.end=c.panel.getBoundingClientRect().height;
    else{
      c.end=0;
      c.panel.classList.add('leaving');
      c.panel.style.top=c.final+'px';
    }
  }
  settle();
  if(off('cards')){
    for(const c of list){c.panel.classList.remove('leaving');c.panel.style.top='';c.panel.hidden=!open}
    return;
  }
  const ms=open?move:move*.8;
  const animations=[];
  const run=(el,frames,options={})=>{
    const a=el.animate(frames,{duration:ms,easing:glide,fill:'backwards',...options});
    animations.push(a);return a;
  };
  // Read every resting position before anything starts to move.
  const after=flow.map(el=>el.getBoundingClientRect().top);
  flow.forEach((el,i)=>{
    const by=before.get(el)-after[i];
    if(Math.abs(by)>.5)run(el,[{transform:'translateY('+by+'px)'},{transform:'none'}]);
  });
  for(const c of list){
    // The card resizes inside a slot of its final height, so nothing else is laid out again.
    c.header.parentElement.style.height=c.final+'px';
    run(c.header,[{height:c.height+'px',minHeight:0},{height:c.final+'px',minHeight:0}]);
    const rewrapped=lines(c.title)!==c.rows;
    const size=c.font/parseFloat(getComputedStyle(c.title).fontSize);
    const now=c.pieces.map(([el])=>el.getBoundingClientRect());
    c.pieces.forEach(([el,from],i)=>{
      const x=from.left-now[i].left,y=from.top-now[i].top;
      const scale=el===c.title&&!rewrapped?size:1;
      if(Math.abs(x)+Math.abs(y)>.5||scale!==1)
        run(el,[{transformOrigin:'0 0',transform:'translate('+x+'px,'+y+'px) scale('+scale+')'},{transformOrigin:'0 0',transform:'none'}]);
      if(el===c.title&&rewrapped)run(el,[{opacity:0},{opacity:1}],{duration:base,delay:fast*.5,easing:enter});
    });
    if(open&&c.picture){
      const [x,y,w,h]=c.picture.box;
      c.thumb.classList.add('leaving');
      c.thumb.style.cssText='left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+h+'px';
      run(c.thumb,[{opacity:c.picture.opacity,transform:'none'},{opacity:0,transform:'scale(.96)'}],
        {duration:fast*1.3,easing:leave,fill:'both'});
    }else if(!open){
      run(c.thumb,[{opacity:0,transform:'scale(.96)'},{opacity:1,transform:'none'}],{duration:base,delay:fast,easing:enter});
    }
    // The panel is uncovered by the cards below it, at exactly their speed.
    const tall=c.panel.getBoundingClientRect().height,cut=v=>'inset(0 -100vw '+Math.max(0,tall-v)+'px)';
    run(c.panel,[{transform:'translateY('+(c.height-c.final)+'px)',clipPath:cut(c.shown)},{transform:'none',clipPath:cut(c.end)}],{fill:'both'});
    run(c.panel,[{opacity:c.opacity},{opacity:open?1:0}],
      open?{duration:base,easing:enter}:{duration:fast*1.3,easing:leave,fill:'both'});
  }
  // One more animation is the clock for the set, and tells an interruption how far it got.
  const clock=run(root,[{},{}]);
  flight={animations,cards:list,clock};
  busy(ms);
  const mine=flight;
  clock.onfinish=()=>{if(flight===mine)land()};
}

// --- Rows that open in place -----------------------------------------------
const sliding=new WeakMap();
function row(details){
  const body=details.querySelector('.xb');
  const running=sliding.get(details);
  const open=running?!running.open:!details.open;
  const from=details.open?body.getBoundingClientRect().height:0;
  const opacity=details.open?+getComputedStyle(body).opacity:0;
  const margin=details.open?parseFloat(getComputedStyle(body).marginBottom):0;
  running?.animation.cancel();
  details.open=true;
  details.classList.toggle('closing',!open);
  const done=()=>{sliding.delete(details);details.classList.remove('closing','sliding');details.open=open};
  if(off('rows'))return done();
  const style=getComputedStyle(body),full=body.getBoundingClientRect().height;
  details.classList.add('sliding');
  const animation=body.animate([
    {height:from+'px',marginBottom:margin+'px',opacity},
    {height:(open?full:0)+'px',marginBottom:open?style.marginBottom:'0px',opacity:open?1:0}
  ],{duration:open?base*1.3:base,easing:glide});
  sliding.set(details,{animation,open});
  animation.onfinish=()=>{if(sliding.get(details)?.animation===animation)done()};
}

// --- Tabs ------------------------------------------------------------------
// The coloured stage switches at once and its contents fade in, so there is no white flash
// and two titles are never on top of each other.
function panels(from,to){
  from.hidden=true;to.hidden=false;
  if(still.matches||!to.offsetParent)return;
  for(const panel of [from,to])panel.classList.remove('entering');
  to.offsetWidth;
  to.classList.add('entering');
  busy(base);
}
// The highlight slides to the picked choice. It is a lit copy of the whole row seen through a moving
// window, so every label stays readable while the highlight passes over it.
function marker(list,picked='[aria-selected=true]'){
  const lit=document.createElement('div');
  lit.className='lit';lit.setAttribute('aria-hidden','true');lit.inert=true;
  const copies=[...list.children].map(tab=>{const c=document.createElement('span');c.textContent=tab.textContent;lit.append(c);return [tab,c]});
  list.append(lit);
  const place=()=>{
    const on=list.querySelector(picked);
    if(!on?.offsetWidth){list.classList.remove('placed');return}
    for(const [tab,c] of copies)c.style.cssText='left:'+tab.offsetLeft+'px;top:'+tab.offsetTop+'px;width:'+tab.offsetWidth+'px;height:'+tab.offsetHeight+'px;font:'+getComputedStyle(tab).font;
    lit.style.clipPath='inset('+on.offsetTop+'px '+(list.clientWidth-on.offsetLeft-on.offsetWidth)+'px '+(list.clientHeight-on.offsetTop-on.offsetHeight)+'px '+on.offsetLeft+'px round 99px)';
    // Only slide once it has a place to slide from.
    if(!list.classList.contains('placed')){list.offsetWidth;list.classList.add('placed')}
  };
  new ResizeObserver(()=>{list.classList.remove('placed');place()}).observe(list);
  return place;
}

// Pictures that pass through one frame: the pumps, the drones and the steps. They stand side by side on a belt,
// and a tap or a finger only says which one the belt should bring in. The belt answers like a spring without
// bounce, from wherever it is and as fast as it is already going, so any number of quick taps stays one movement.
//   nodes(item)      the elements that move for it
//   wide()           the width of the frame in px
//   next(item,way)   its neighbor on that side, for a finger
//   show(item,on)    an item other than the picked one comes into the frame, or has left it
//   settled(item)    the belt has come to rest
//   heavy            the first frame takes long to draw (3D), so the clock waits for it
const SLIDE='cubic-bezier(.32,.72,0,1)',PULL=15,LASTS=620;
function belt({nodes,wide,next,show,settled,heavy}){
  let places=new Map(),goal=null,rest=0,clock=null,from=null,moving=[],speed=0,held=null;
  const shift=(item,p,w)=>'translateX('+((places.get(item)-p)*w).toFixed(2)+'px)';
  const at=t=>{const {d,v,to}=from,e=Math.exp(-PULL*t),b=v+PULL*d;return {p:to+(d+b*t)*e,v:(v-PULL*b*t)*e}};
  // Where the belt is, in frame widths, and how fast it runs, in widths per second.
  function stop(){
    const now=clock?at(Math.min(LASTS,+clock.currentTime||0)/1000):{p:rest,v:speed};
    clock=null;rest=now.p;speed=0;
    return now;
  }
  const release=()=>{moving.forEach(a=>a.cancel());moving=[]};
  function drop(item){places.delete(item);for(const el of nodes(item))el.style.transform='';show(item,false)}
  function trim(){for(const [item,place] of [...places])if(item!==goal&&Math.abs(place-rest)>=1)drop(item)}
  function add(item,way){
    if(places.has(item))return;
    const all=[...places.values()];
    places.set(item,way>0?Math.max(...all)+1:Math.min(...all)-1);
  }
  function hold(p){
    rest=p;const w=wide();
    for(const item of places.keys())for(const el of nodes(item))el.style.transform=shift(item,p,w);
  }
  function set(item){
    stop();release();goal=item;
    for(const other of [...places.keys()])drop(other);
    places.set(item,0);rest=0;
  }
  function land(){const item=goal;set(item);settled?.(item)}
  function go(item,way=0){
    const now=stop();
    held=null;
    if(still.matches){set(item);settled?.(item);return}
    trim();add(item,way);goal=item;
    for(const other of places.keys())if(other!==item)show(other,true);
    const to=places.get(item),d=now.p-to;
    // Thrown hard at its place, it still doesn't run past it.
    const v=now.v*d<0?Math.sign(now.v)*Math.min(Math.abs(now.v),PULL*Math.abs(d)):Math.max(-6,Math.min(6,now.v));
    from={d,v,to};
    const w=wide(),steps=Math.round(LASTS/1000*60),path=Array.from({length:steps+1},(_,i)=>i===steps?to:at(i/steps*LASTS/1000).p);
    const old=moving;moving=[];
    for(const one of places.keys())for(const el of nodes(one)){
      el.style.transform='';
      moving.push(el.animate(path.map(p=>({transform:shift(one,p,w)})),{duration:LASTS,fill:'both'}));
    }
    old.forEach(a=>a.cancel());
    busy(LASTS);
    const mine=clock=moving[0],run=moving;
    if(heavy&&!old.length){
      run.forEach(a=>a.pause());
      requestAnimationFrame(()=>requestAnimationFrame(()=>{if(clock===mine)run.forEach(a=>a.play())}));
    }
    mine.finished.then(()=>{if(clock===mine)land()},()=>{});
  }
  // A finger takes hold of the belt where it is.
  function grab(){const {p}=stop();hold(p);release();held=p}
  function pull(by){
    if(held===null)return;
    const place=places.get(goal);
    let p=held-by/wide();
    const way=p>place?1:-1,near=next(goal,way);
    // It gives a little beyond the first and the last.
    if(!near)p=place+(p-place)*.25;
    else if(!places.has(near)){places.set(near,place+way);show(near,true)}
    hold(p);
    trim();
  }
  // Let go, with the finger's speed in px per ms. Returns the item it is thrown to, if any.
  function letGo(pace){
    if(held===null)return null;
    held=null;speed=Math.max(-9,Math.min(9,-pace*1000/wide()));
    const off=rest-places.get(goal),way=off>0?1:-1,near=next(goal,way);
    return near&&(Math.abs(off)>.3||speed*way>1)&&speed*way>-1?near:null;
  }
  return {set,go,grab,pull,letGo,get picked(){return goal}};
}
// A sideways drag on a frame moves its belt. pick(item) does what a tap on that item's button does; tap() is a plain tap.
function swipe(frame,line,{pick,ready=()=>true,tap}){
  let drag=null;
  frame.addEventListener('pointerdown',e=>{
    // The screen's own edge belongs to the phone's Back swipe.
    if(!e.isPrimary||e.button!==0||e.pointerType==='touch'&&e.clientX<24)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,on:false,trail:[]};
  });
  frame.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId||still.matches||!ready())return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.on){
      if(Math.abs(dx)<8||Math.abs(dx)<=Math.abs(dy))return;
      drag.on=true;drag.x+=Math.sign(dx)*8;frame.setPointerCapture(e.pointerId);line.grab();
    }
    drag.trail=drag.trail.filter(p=>e.timeStamp-p.t<90);drag.trail.push({t:e.timeStamp,x:e.clientX});
    line.pull(e.clientX-drag.x);
  });
  const end=e=>{
    // A touch starts out held by the picture under the finger, and letting go of that is not the end of the swipe.
    if(drag?.id!==e.pointerId||e.type==='lostpointercapture'&&e.target!==frame)return;
    const {on,trail,x,y}=drag;drag=null;
    if(!on){if(e.type==='pointerup'&&Math.hypot(e.clientX-x,e.clientY-y)<8)tap?.();return}
    const a=trail[0],b=trail.at(-1),pace=trail.length>1&&e.timeStamp-b.t<90?(b.x-a.x)/Math.max(8,b.t-a.t):0;
    const to=line.letGo(e.type==='pointerup'?pace:0);
    if(to&&e.type==='pointerup')pick(to);else line.go(line.picked);
  };
  for(const type of ['pointerup','pointercancel','lostpointercapture'])frame.addEventListener(type,end);
}
// Going to a part of the page: cut there, and let it settle into place, so nothing races past.
let settling=null;
function go(top){
  const was=scrollY;
  scrollTo({top,behavior:'instant'});
  const way=Math.sign(scrollY-was);
  // Already there: nothing moves.
  if(still.matches||Math.abs(scrollY-was)<2)return;
  settling?.cancel();
  settling=document.querySelector('main').animate([{transform:'translateY('+way*72+'px)'},{transform:'none'}],{duration:380,easing:SLIDE});
}

// Momentum after a drag, the same for galleries and 3D models. Velocities are per millisecond.
function coast(velocity,step){
  let last=performance.now(),frame=0;
  const stop=()=>cancelAnimationFrame(frame);
  if(off('coast'))return stop;
  const tick=now=>{
    const dt=Math.min(40,Math.max(0,now-last));last=now;
    step(velocity.map(v=>v*dt));
    velocity=velocity.map(v=>v*Math.pow(.9945,dt));
    if(Math.hypot(...velocity)>.012)frame=requestAnimationFrame(tick);
  };
  if(Math.hypot(...velocity)>.05)frame=requestAnimationFrame(tick);
  return stop;
}
// The --glide curve for values that CSS can't animate, such as the 3D camera.
const [x1,y1,x2,y2]=glide.match(/-?[\d.]+/g).map(Number);
const bezier=(a,b,t)=>3*a*t*(1-t)**2+3*b*t*t*(1-t)+t**3;
function curve(x){
  let lo=0,hi=1;
  for(let i=0;i<18;i++){const mid=(lo+hi)/2;if(bezier(x1,x2,mid)<x)lo=mid;else hi=mid}
  return x>=1?1:bezier(y1,y2,(lo+hi)/2);
}
function tween(ms,step){
  let start,frame=0;
  const stop=()=>cancelAnimationFrame(frame);
  if(off('view')||!ms){step(1);return stop}
  const tick=now=>{
    start??=now;
    const t=Math.min(1,(now-start)/ms);
    step(curve(t));
    if(t<1)frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
  return stop;
}
// iPhones only show pressed states when the page listens for touches.
document.addEventListener('touchstart',()=>{},{passive:true});
return {belt,swipe,go,SLIDE,still,off,fast,base,move,enter,leave,glide,idle,busy,lock,cards,land,row,panels,marker,coast,tween};
})();
