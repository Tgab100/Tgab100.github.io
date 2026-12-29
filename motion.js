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
// The highlight slides to the picked tab.
function marker(list){
  const place=()=>{
    const tab=list.querySelector('[aria-selected=true]');
    if(!tab.offsetWidth){list.classList.remove('placed');return}
    list.style.setProperty('--x',tab.offsetLeft+'px');
    list.style.setProperty('--w',tab.offsetWidth+'px');
    // Only slide once it has a place to slide from.
    if(!list.classList.contains('placed')){list.offsetWidth;list.classList.add('placed')}
  };
  new ResizeObserver(()=>{list.classList.remove('placed');place()}).observe(list);
  return place;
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
return {still,off,fast,base,move,enter,leave,glide,idle,busy,lock,cards,land,row,panels,marker,coast,tween};
})();
