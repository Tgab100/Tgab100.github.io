// Two ways to open a project card, to try side by side.
//   grow   the card becomes the project's own page, and the product travels with it
//   slide  its page slides in from the right, over the list
window.Directions=(()=>{
'use strict';
const root=document.documentElement,M=Motion;
const OPEN=460,CLOSE=380;
const TRAVEL='cubic-bezier(.36,0,.1,1)';      // the product: eases out of its card and into its place
const PUSH='cubic-bezier(.32,.72,0,1)';     // a whole page: the iPhone's own page curve
let mode='grow';
try{mode=localStorage.getItem('opening')||mode}catch{}
if(!['grow','slide'].includes(mode))mode='grow';
root.dataset.open=mode;
const rect=el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
const run=(el,frames,o)=>el.animate(frames,{easing:M.glide,fill:'both',...o});

// The product and its panel are drawn from one clock, frame by frame, so they can't drift apart.
// (Two separate browser animations with the same curve did drift in Safari's engine.)
const travelCurve=(()=>{
  const [x1,y1,x2,y2]=TRAVEL.match(/-?[\d.]+/g).map(Number),B=(a,b,t)=>3*a*t*(1-t)**2+3*b*t*t*(1-t)+t**3;
  return x=>{let lo=0,hi=1;for(let i=0;i<18;i++){const m=(lo+hi)/2;if(B(x1,x2,m)<x)lo=m;else hi=m}return x<=0?0:x>=1?1:B(y1,y2,(lo+hi)/2)};
})();
function drive(el,ms,step){
  // An empty animation is the clock, so this keeps time with the fades and can turn round like them.
  const clock=el.animate([{},{}],{duration:ms,fill:'both'});
  let frame=0;
  const draw=()=>step(travelCurve(clock.effect.getComputedTiming().progress??0));
  const tick=()=>{draw();frame=requestAnimationFrame(tick)};
  tick();
  return {finished:clock.finished.then(()=>{cancelAnimationFrame(frame);draw()}),reverse:()=>clock.reverse(),finish:()=>clock.finish(),
    cancel(){cancelAnimationFrame(frame);clock.cancel()}};
}

// --- Where the product itself sits inside a picture ------------------------
const boxes=new Map();
function solid(img){
  const key=img.currentSrc||img.src;
  if(boxes.has(key))return boxes.get(key);
  let box=[0,0,1,1];
  if(img.naturalWidth)try{
    const w=160,h=Math.round(w*img.naturalHeight/img.naturalWidth),c=document.createElement('canvas');
    c.width=w;c.height=h;
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,w,h);
    const d=g.getImageData(0,0,w,h).data;let a=w,b=h,e=0,f=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[4*(y*w+x)+3]>150){a=Math.min(a,x);e=Math.max(e,x+1);b=Math.min(b,y);f=Math.max(f,y+1)}
    if(e>a)box=[a/w,b/h,e/w,f/h];
    boxes.set(key,box);
  }catch{}
  return box;
}
// Screen box of the product in a "contain" picture.
function product(img){
  const r=rect(img),s=getComputedStyle(img),n=k=>parseFloat(s[k])||0;
  const x=r.x+n('paddingLeft'),y=r.y+n('paddingTop'),w=r.w-n('paddingLeft')-n('paddingRight'),h=r.h-n('paddingTop')-n('paddingBottom');
  const k=Math.min(w/img.naturalWidth,h/img.naturalHeight),W=img.naturalWidth*k,H=img.naturalHeight*k,b=solid(img);
  const X=x+(w-W)/2,Y=y+(h-H)/2;
  return {x:X+b[0]*W,y:Y+b[1]*H,w:(b[2]-b[0])*W,h:(b[3]-b[1])*H};
}
// What the card's picture turns into on the opened project.
function landing(item){
  const shown=(from,s)=>[...from.querySelectorAll(s)].find(el=>el.getClientRects().length);
  const chapter=item.querySelector('.chapter:not([hidden])')||item;
  const orbit=shown(chapter,'.orbit');
  if(orbit){
    // Only a model at its home view matches the picture. Turned, zoomed or exploded, it fades instead.
    if(!orbit.homeBox||orbit.matches('.moved,.exploding,.stills'))return {stage:orbit};
    return {stage:orbit,orbit,box:()=>{const r=rect(orbit),b=orbit.homeBox();return {x:r.x+orbit.clientLeft+b.x,y:r.y+orbit.clientTop+b.y,w:b.w,h:b.h}}};
  }
  const picture=shown(chapter,'.product .view img');
  // The card shows the lever pump, so nothing travels to the button pump.
  if(picture?.naturalWidth&&chapter.id!=='button')return {stage:picture.parentElement,picture,box:()=>product(picture)};
  return {stage:picture?.parentElement};
}

// The travelling pictures are loaded and decoded before they are needed. Safari shows a new copy
// of a picture empty, and measures it as zero, until it has loaded again.
// A project that lands on a 3D model has a second picture without the soft shadow, because the model has none.
const sprites=new Map();
function sprite(img){
  const src=img.currentSrc||img.src;
  let el=sprites.get(src);
  if(!el){
    el=document.createElement('div');
    for(const from of [src,img.dataset.fly]){
      if(!from)continue;
      const pic=new Image();pic.alt='';pic.decoding='sync';pic.src=from;pic.decode?.().catch(()=>{});el.append(pic);
    }
    sprites.set(src,el);
  }
  return el;
}
// One picture that travels from box a to box b (boxes are the product, not the file).
function actor(img,parent){
  const el=sprite(img),b=solid(img),shadow=el.children[1]&&el.firstChild;
  el.className='actor';el.style.cssText='';if(shadow)shadow.style.opacity='';
  parent.append(el);
  // CSS size is the largest it will be, so it is only ever scaled down.
  const ratio=img.naturalHeight/img.naturalWidth;
  return {el,shadow,fly(from,to){
    const width=Math.max(from.w,to.w)/(b[2]-b[0]);
    el.style.width=width+'px';el.style.height=width*ratio+'px';
    return t=>{
      const q=mix(from,to,t),k=q.w/(b[2]-b[0])/width;
      el.style.transform='translate('+(q.x-b[0]*width*k)+'px,'+(q.y+q.h/2-(b[1]+b[3])/2*width*ratio*k)+'px) scale('+k+')';
    };
  },hold(orbit){
    // Stay as the model's picture until the real one has been drawn underneath, then go in one frame.
    const r=el.getBoundingClientRect(),o=orbit.getBoundingClientRect();
    if(shadow)shadow.style.opacity=0;
    el.className='held';
    el.style.cssText='left:'+(r.left-o.left-orbit.clientLeft)+'px;top:'+(r.top-o.top-orbit.clientTop)+'px;width:'+r.width+'px;height:'+r.height+'px';
    orbit.querySelector('.orbit-surface').append(el);
    const drop=()=>{if(orbit.classList.contains('ready')){watch.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{if(el.className==='held')el.remove()}))}};
    const watch=new MutationObserver(drop);watch.observe(orbit,{attributes:true,attributeFilter:['class']});drop();
  }};
}
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,w:a.w+(b.w-a.w)*t,h:a.h+(b.h-a.h)*t});
const live=orbit=>orbit?.querySelector('canvas');
const hide=(t,on)=>{t.picture?.classList.toggle('in-flight',on);live(t.orbit)?.classList.toggle('in-flight',on)};

// --- Projects ---------------------------------------------------------------
let page=null;   // {item,slot,flight}
const others=item=>[...document.querySelectorAll('.nav,.grid-head,.ihd,.it,.others,#about,#contact')].filter(el=>el!==item);
function state(item,open){
  const header=item.querySelector('.ib'),panel=item.querySelector('.ip');
  header.setAttribute('aria-expanded',open);
  // On its own page the circle is a close button; the heading still names the project.
  if(open)header.setAttribute('aria-label','Close '+header.querySelector('span').textContent);
  else header.removeAttribute('aria-label');
  panel.inert=!open;panel.hidden=!open;
}
function openPage(item,start){
  const under=page;     // the project it was opened from stays behind it until it has arrived
  const real=item.querySelector('.ib .th');
  // Everything is measured on the card itself, before anything changes.
  const card=item.querySelector('.ib');
  start??={card:rect(card),product:product(real),words:words(card)};
  const slot=item.cloneNode(false),head=item.querySelector('.ih').cloneNode(true);
  slot.removeAttribute('id');slot.className='it slot';slot.inert=true;slot.style.cssText='--tint:'+getComputedStyle(item).getPropertyValue('--tint')+';--soft:'+getComputedStyle(item).getPropertyValue('--soft');
  head.querySelector('.ib').removeAttribute('aria-controls');
  slot.append(head);
  // The list keeps the picture that is already on screen, and the page takes the copy.
  const copy=head.querySelector('.th');real.replaceWith(copy);head.querySelector('.ib').prepend(real);
  item.before(slot);
  item.classList.add('sheet');
  under?.item.classList.add('under');
  item.inert=false;state(item,true);item.scrollTop=0;
  others(item).forEach(el=>{if(el!==slot)el.inert=true});
  M.lock(true);
  page={item,slot,start,real,copy,under};
  addNext(item);
  travel(true);
}
function closePage(quick){
  if(!page)return;
  if(page.flight){
    if(page.closing)return;
    if(page.under){page.leaving=true;return}      // wait for the landing, then close
    page.closing=true;page.flight.forEach(a=>a.reverse());return;     // tapped again on the way: turn round
  }
  if(quick||M.still.matches){finishClose(page);return}
  page.closing=true;travel(false);
}
function finishClose(p){
  const {item,slot,real,copy,extras=[]}=p;
  extras.forEach(el=>el.remove());
  p.flight?.forEach(a=>a.cancel());
  item.classList.remove('sheet','flying','under','scrolled');
  item.style.clipPath='';
  item.querySelectorAll('.in-flight,.clear,.lift').forEach(el=>el.classList.remove('in-flight','clear','lift'));
  item.querySelectorAll('.held,.next').forEach(el=>el.remove());
  state(item,false);
  copy.replaceWith(real);
  slot.remove();
  M.lock(false);
  if(p!==page){item.inert=true;return}
  page=null;
  others(item).forEach(el=>el.inert=false);
  item.querySelector('.ib').focus({preventScroll:true});
}
// The card's words, lifted off with the panel they sit on.
function words(card){
  const copy=card.closest('.ih').cloneNode(true),box=document.createElement('div'),r=rect(card);
  copy.style.cssText='position:static;margin:0;height:100%';
  copy.querySelector('.th').style.visibility='hidden';
  box.className='words';box.style.width=r.w+'px';box.style.height=r.h+'px';box.inert=true;
  box.append(copy);
  return box;
}
function travel(open){
  const {item,slot,under}=page,ms=open?OPEN:CLOSE;
  if(M.still.matches){if(open){if(under)finishClose(under)}else finishClose(page);return}
  const flight=page.flight=[],extras=page.extras=[];
  const go=(el,a,b,o={})=>{const an=run(el,open?[a,b]:[b,a],{duration:ms,...o});flight.push(an);return an};
  const add=(className,parent=document.body)=>{const el=document.createElement('div');el.className=className;parent.append(el);extras.push(el);return el};
  let done=()=>{};
  if(open)page.slides=mode==='slide';
  if(page.slides){
    // Arrive with the product already on its stage, not a loading ring.
    const target=open&&landing(item);
    if(target?.orbit&&!target.orbit.classList.contains('ready')){
      const pic=actor(page.real,item),b=target.box();
      target.orbit.classList.add('landed');pic.fly(b,b)(0);pic.hold(target.orbit);
    }
    go(item,{transform:'translateX(100%)'},{transform:'none'},{easing:PUSH});
    for(const el of under?[under.item]:others(item))go(el,{transform:'none'},{transform:'translateX(-24vw)'},{easing:PUSH});
    go(add('dim'),{opacity:0},{opacity:.32});
  }else{
    // The card itself opens into the page. Its edges move out over the list, uncovering the finished page,
    // while the product travels to its place. Nothing is ever empty, and old and new words never overlap.
    const start=open?page.start:null,thumb=page.real,target=landing(item),button=slot.querySelector('.ib');
    const card=start?start.card:rect(button),full={x:0,y:0,w:innerWidth,h:innerHeight},round=parseFloat(getComputedStyle(button).borderRadius)||20;
    const stage=target.stage?rect(target.stage):{...card,y:-card.h},lift=target.stage&&(target.stage.closest('.product,.render-stage')||target.stage);
    // A stage that has been scrolled away waits just above the screen.
    const shift=Math.max(0,-stage.h-stage.y);stage.y+=shift;
    item.classList.add('flying');
    item.classList.toggle('scrolled',item.scrollTop>4);
    if(open)target.orbit?.classList.add('landed');
    // Shares of the journey, counted from the card: when each part goes and comes.
    const fade=(el,from,to,at,end)=>{const an=run(el,open?[{opacity:from},{opacity:to}]:[{opacity:to},{opacity:from}],
      {duration:ms*(end-at),delay:ms*(open?at:1-end),easing:'linear'});flight.push(an)};
    go(add('dim'),{opacity:0},{opacity:.32},{easing:'linear'});
    const bg=add('actor-stage',item),text=start?start.words:words(button);
    bg.append(text);fade(text,1,0,0,.24);
    const pic=actor(thumb,item);extras.push(pic.el);
    const a=start?start.product:product(thumb);
    const b=target.box?target.box():{x:stage.x+stage.w/2-a.w/2,y:stage.y+stage.h/2-a.h/2,w:a.w,h:a.h};
    if(target.box)b.y+=shift;
    const fly=pic.fly(a,b),glow=getComputedStyle(button).getPropertyValue('--model-center').match(/[\d.]+/g).map(Number);
    if(pic.shadow&&target.box)fade(pic.shadow,1,0,.35,.9);
    if(!target.box){fade(pic.el,1,0,.1,.4);fade(bg,1,0,.6,.95)}
    else{target.stage.classList.add('clear');lift.classList.add('lift');hide(target,true)}
    // Labels and buttons on the stage come with the page around them, and go before the product leaves.
    if(lift)for(const el of lift.querySelectorAll('.results,.orbit-controls,.orbit:not(.interacted) .drag-hint'))
      fade(el,0,el.matches('.drag-hint')?.8:1,open?.35:.75,open?.75:1);
    flight.push(drive(bg,ms,at=>{
      const t=open?at:1-at,q=mix(card,stage,t),c=mix(card,full,t);
      for(const [k,name] of [['x','left'],['y','top'],['w','width'],['h','height']])bg.style[name]=q[k]+'px';
      bg.style.setProperty('--model-center',glow[0]+(50-glow[0])*t+'% '+(glow[1]+(45-glow[1])*t)+'%');
      item.style.clipPath='inset('+c.y+'px '+(innerWidth-c.x-c.w)+'px '+(innerHeight-c.y-c.h)+'px '+c.x+'px round '+round*(1-t)+'px)';
      fly(t);
    }));
    // The picture underneath is decoded by the time the travelling one lets go.
    if(open&&target.picture?.decode)flight.push({finished:target.picture.decode().catch(()=>{}),cancel(){},reverse(){},finish(){}});
    done=()=>{
      item.style.clipPath='';
      target.stage?.classList.remove('clear');lift?.classList.remove('lift');hide(target,false);
      if(target.orbit){extras.splice(extras.indexOf(pic.el),1);pic.hold(target.orbit)}
    };
  }
  M.busy(ms);
  const mine=page;
  Promise.all(flight.map(a=>a.finished)).then(()=>{
    if(page!==mine)return;
    if(mine.closing){finishClose(mine);return}
    done();
    extras.forEach(el=>el.remove());
    flight.forEach(a=>a.cancel());
    item.classList.remove('flying');
    mine.flight=null;
    if(mine.under){finishClose(mine.under);mine.under=null}
    if(mine.leaving)closePage();
  }).catch(()=>{});
}

// The next project's card stands at the foot of the page and opens with the same gesture.
function addNext(item){
  const all=[...document.querySelectorAll('.acc>.it:not(.slot)')],next=all[(all.indexOf(item)+1)%all.length];
  const box=document.createElement('div'),label=document.createElement('p'),card=next.querySelector('.ih').cloneNode(true);
  box.className='next';label.textContent='Next project';
  const look=getComputedStyle(next);
  for(const v of ['--tint','--soft'])card.style.setProperty(v,look.getPropertyValue(v));
  const button=card.querySelector('.ib');button.removeAttribute('aria-controls');button.removeAttribute('aria-label');button.removeAttribute('aria-expanded');button.setAttribute('aria-expanded','false');
  box.append(label,card);item.append(box);
  button.addEventListener('click',()=>{
    if(!page||page.flight)return;
    const start={card:rect(button),product:product(button.querySelector('.th')),words:words(button)};
    next.scrollIntoView({block:'center',behavior:'instant'});
    try{history.replaceState({opened:next.id},'','#'+next.id)}catch{}
    openPage(next,start);
  });
}
// A link such as #falcon opens its project straight away, already on the right part.
function link(item){
  if(page?.item!==item){
    if(page)closePage(true);
    item.scrollIntoView({block:'center',behavior:'instant'});
    openPage(item);page.flight?.forEach(a=>a.finish());
  }
  return true;
}

function project(item){
  if(page){leave();return true}
  // The browser's Back button or a swipe from the edge closes the page too. The list is already at the
  // right place behind it, so the browser must not scroll it on the way back.
  try{history.scrollRestoration='manual';history.pushState({opened:item.id},'','#'+item.id)}catch{}
  openPage(item);
  return true;
}
// --- Experience entries: always open in place, because they are short text ----
// The bullets are already where they belong. The rows below move down and uncover them, and cover
// them again on closing. A second tap on the way turns round.
let rowFlight=null;
function row(details){
  if(rowFlight?.details===details){rowFlight.turn();return true}
  rowFlight?.end();
  const body=details.querySelector('.xb'),li=details.closest('li'),open=!details.open;
  if(M.still.matches){details.open=open;return true}
  const below=[];
  for(let el=li;el&&el.id!=='about';el=el.parentElement)for(let n=el.nextElementSibling;n;n=n.nextElementSibling)if(!(el.matches('.cols>div')&&innerWidth>940))below.push(n);
  below.push(document.getElementById('contact'));
  const tops=()=>below.map(el=>el.getBoundingClientRect().top);
  details.open=true;const wide=tops();
  details.open=false;const tight=tops();
  details.open=true;
  const by=below.map((el,i)=>wide[i]-tight[i]),gap=by[0]||body.offsetHeight;
  let to=open;
  const show=f=>{below.forEach((el,i)=>{if(Math.abs(by[i])>.5)el.style.transform='translateY('+-by[i]*(1-f)+'px)'});body.style.clipPath='inset(0 0 '+gap*(1-f)+'px 0)'};
  details.classList.toggle('closing',!open);
  const clock=drive(body,open?340:300,t=>show(open?t:1-t));
  const end=()=>{if(rowFlight!==mine)return;rowFlight=null;clock.cancel();below.forEach(el=>el.style.transform='');body.style.clipPath='';details.classList.remove('closing');details.open=to};
  const mine=rowFlight={details,end,turn(){to=!to;details.classList.toggle('closing',!to);clock.reverse()}};
  clock.finished.then(end).catch(()=>{});
  return true;
}

// --- Leaving ----------------------------------------------------------------
let byTap=false;
function leave(){
  const tracked=history.state?.opened;
  closePage();
  if(tracked){byTap=true;history.back();setTimeout(()=>byTap=false,400)}
}
addEventListener('popstate',()=>{
  setTimeout(()=>{history.scrollRestoration='auto'},100);
  if(byTap){byTap=false;return}
  if(page)closePage();
});
addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('.lb-x.on,.orbit.expanded'))return;
  if(page)leave();
});

addEventListener('DOMContentLoaded',()=>{
  for(const img of document.querySelectorAll('.ib .th'))img.complete&&img.naturalWidth?sprite(img):img.addEventListener('load',()=>sprite(img),{once:true});
  const bar=document.createElement('div');
  bar.className='switch';bar.setAttribute('role','group');bar.setAttribute('aria-label','Opening animation');
  for(const [key,name] of [['grow','1 Grow'],['slide','2 Slide']]){
    const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('aria-pressed',key===mode);
    b.onclick=()=>{
      if(key===mode)return;
      if(page)closePage(true);
      M.land();rowFlight?.end();
      document.querySelectorAll('.it').forEach(item=>state(item,false));
      document.querySelectorAll('.xd details').forEach(d=>d.open=false);
      const all=document.getElementById('all');all.textContent='Expand all';all.setAttribute('aria-pressed','false');
      mode=key;root.dataset.open=key;
      try{localStorage.setItem('opening',key)}catch{}
      for(const x of bar.children)x.setAttribute('aria-pressed',x===b);
    };
    bar.append(b);
  }
  document.body.append(bar);
});
return {project,row,link};
})();
