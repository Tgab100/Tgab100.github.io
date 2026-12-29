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
  const find=s=>{const el=item.querySelector(s);return el&&el.getClientRects().length?el:null};
  const chapter=item.querySelector('.chapter:not([hidden])')||item;
  const orbit=[...chapter.querySelectorAll('.orbit')].find(o=>o.getClientRects().length);
  if(item.id==='smart-planter'&&orbit){
    // The home view of the live model, measured at phone, tablet and desktop size.
    const s=rect(orbit),[h,cy]=innerWidth<=700?[.59,.435]:innerWidth<=940?[.655,.448]:[.711,.474];
    const H=s.h*h,W=H*.813;
    return {stage:orbit,orbit,box:()=>{const r=rect(orbit);return {x:r.x+r.w/2-W/2,y:r.y+r.h*cy-H/2,w:W,h:H}}};
  }
  if(orbit)return {stage:orbit};
  const overview=[...chapter.querySelectorAll('.overview.on')].find(o=>o.getClientRects().length);
  if(overview?.naturalWidth&&chapter.id!=='button')return {stage:overview.parentElement,picture:overview,box:()=>product(overview)};
  if(overview)return {stage:overview.parentElement};
  const build=find('[data-build=falcon] img');
  if(build)return {stage:build.closest('.comparison')};   // drawn from another angle, so the product doesn't travel to it
  const tile=find('.other img');
  if(tile&&!tile.naturalWidth)return {stage:tile.parentElement};   // not loaded yet, so it has no size to travel to
  if(tile)return {stage:tile.parentElement,picture:tile,box:()=>product(tile)};
  return {};
}
const seen=b=>b&&b.y<innerHeight&&b.y+b.h>0;

// The travelling pictures are loaded and decoded before they are needed. Safari shows a new copy
// of a picture empty, and measures it as zero, until it has loaded again.
const sprites=new Map();
function sprite(img){
  const src=img.currentSrc||img.src;
  let el=sprites.get(src);
  if(!el){el=new Image();el.alt='';el.decoding='sync';el.src=src;el.decode?.().catch(()=>{});sprites.set(src,el)}
  return el;
}
// One picture that travels from box a to box b (boxes are the product, not the file).
function actor(img,parent){
  const el=sprite(img),b=solid(img);
  el.getAnimations().forEach(a=>a.cancel());
  el.className='actor';el.style.cssText='';
  parent.append(el);
  // CSS size is the largest it will be, so it is only ever scaled down.
  const ratio=img.naturalHeight/img.naturalWidth;
  return {el,fly(from,to){
    const width=Math.max(from.w,to.w)/(b[2]-b[0]);
    el.style.width=width+'px';el.style.height=width*ratio+'px';
    const at=q=>{const k=q.w/(b[2]-b[0])/width;return 'translate('+(q.x-b[0]*width*k)+'px,'+(q.y+q.h/2-(b[1]+b[3])/2*width*ratio*k)+'px) scale('+k+')'};
    const mix=t=>({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,w:from.w+(to.w-from.w)*t,h:from.h+(to.h-from.h)*t});
    return t=>{el.style.transform=at(mix(t))};
  },hold(orbit){
    // Stay as the model's picture until the real one is ready.
    const r=el.getBoundingClientRect(),o=orbit.getBoundingClientRect();
    el.getAnimations().forEach(a=>a.cancel());
    el.className='held';
    el.style.cssText='left:'+(r.left-o.left-orbit.clientLeft)+'px;top:'+(r.top-o.top-orbit.clientTop)+'px;width:'+r.width+'px;height:'+r.height+'px';
    orbit.querySelector('.orbit-surface').append(el);
    const drop=()=>{if(orbit.classList.contains('ready')){watch.disconnect();setTimeout(()=>el.remove(),M.base+60)}};
    const watch=new MutationObserver(drop);watch.observe(orbit,{attributes:true,attributeFilter:['class']});drop();
  }};
}
const live=orbit=>orbit?.querySelector('canvas');
const hide=(t,on)=>{t.picture?.classList.toggle('in-flight',on);live(t.orbit)?.classList.toggle('in-flight',on)};

// --- Projects ---------------------------------------------------------------
let page=null;   // {item,slot,flight}
const others=item=>[...document.querySelectorAll('.nav,.grid-head,.ihd,.it,#about,#contact')].filter(el=>el!==item);
function state(item,open){
  const header=item.querySelector('.ib'),panel=item.querySelector('.ip');
  header.setAttribute('aria-expanded',open);
  // On its own page the circle is a close button; the heading still names the project.
  if(open)header.setAttribute('aria-label','Close '+header.querySelector('span').textContent);
  else header.removeAttribute('aria-label');
  panel.inert=!open;panel.hidden=!open;
}
function openPage(item,start){
  const fromNext=!!start;
  const real=item.querySelector('.ib .th');
  // Everything is measured on the card itself, before anything changes.
  start??={card:rect(item.querySelector('.ib')),product:product(real)};
  const slot=item.cloneNode(false),card=item.querySelector('.ih').cloneNode(true);
  slot.removeAttribute('id');slot.className='it slot';slot.inert=true;slot.style.cssText='--tint:'+getComputedStyle(item).getPropertyValue('--tint')+';--soft:'+getComputedStyle(item).getPropertyValue('--soft');
  card.querySelector('.ib').removeAttribute('aria-controls');
  slot.append(card);
  // The list keeps the picture that is already on screen, and the page takes the copy.
  const copy=card.querySelector('.th');real.replaceWith(copy);card.querySelector('.ib').prepend(real);
  item.before(slot);
  item.classList.add('sheet');
  state(item,true);item.scrollTop=0;
  others(item).forEach(el=>{if(el!==slot)el.inert=true});
  M.lock(true);
  page={item,slot,start,real,copy,next:fromNext};
  addNext(item);
  travel(true);
}
function closePage(quick){
  if(!page)return;
  if(page.flight){                       // tapped again on the way: turn round
    if(page.closing)return;
    page.closing=true;page.flight.forEach(a=>a.reverse());return;
  }
  if(quick||M.still.matches){finishClose();return}
  page.closing=true;travel(false);
}
function finishClose(){
  const {item,slot,real,copy,extras=[]}=page;
  extras.forEach(el=>el.remove());
  page.flight?.forEach(a=>a.cancel());
  item.classList.remove('sheet','flying');
  item.querySelectorAll('.in-flight').forEach(el=>el.classList.remove('in-flight'));
  item.querySelectorAll('.held,.next').forEach(el=>el.remove());
  state(item,false);
  real.style.visibility='';copy.replaceWith(real);
  slot.remove();
  others(item).forEach(el=>el.inert=false);
  const back=page.item;page=null;
  M.lock(false);
  back.querySelector('.ib').focus({preventScroll:true});
}
function travel(open){
  const {item,slot}=page,ms=open?OPEN:CLOSE;
  if(M.still.matches){if(!open)finishClose();return}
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
      pic.fly(b,b)(0);pic.hold(target.orbit);
    }
    go(item,{transform:'translateX(100%)'},{transform:'none'},{easing:PUSH});
    for(const el of others(item))go(el,{transform:'none'},{transform:'translateX(-24vw)'},{easing:PUSH});
    go(add('dim'),{opacity:0},{opacity:.32});
  }else{
    // Only the product and its panel travel. Everything else fades, and old text is gone before new text arrives.
    item.classList.add('flying');
    const start=open?page.start:null,thumb=page.real,target=landing(item);
    const from=start?start.card:rect(slot.querySelector('.ib'));
    const stage=target.stage&&rect(target.stage),travels=seen(stage);
    // Shares of the journey, not seconds: when each part goes and comes.
    const fade=(el,from,to,at,end,o={})=>{const an=run(el,[{opacity:from},{opacity:to}],{duration:ms*(end-at),delay:ms*at,easing:'linear',...o});flight.push(an);return an};
    if(open)fade(add('backing'),page.next?1:0,1,0,.25);else fade(add('backing'),1,0,.5,.95);
    if(travels){
      const bg=add('actor-stage',item);
      const cap=r=>({...r,h:Math.min(r.h,innerHeight*1.2)}),A=cap(open?from:stage),B=cap(open?stage:from);
      const panel=t=>{for(const [k,name] of [['x','left'],['y','top'],['w','width'],['h','height']])bg.style[name]=A[k]+(B[k]-A[k])*t+'px'};
      // It covers the card's words at once, and at the far end it hands over to the page's own panel,
      // which stays hidden until then so there are never two edges.
      const [k1,k2]=open?[.16,.86]:[.12,.6],first=open&&page.next?1:0;
      flight.push(run(bg,[{opacity:first},{opacity:1,offset:k1},{opacity:1,offset:k2},{opacity:0}],{duration:ms,easing:'linear'}));
      flight.push(run(target.stage,open?[{opacity:0},{opacity:0,offset:.85},{opacity:1,offset:.86},{opacity:1}]:
        [{opacity:1},{opacity:1,offset:.12},{opacity:0,offset:.13},{opacity:0}],{duration:ms,easing:'linear'}));
      const pic=actor(thumb,item);extras.push(pic.el);
      const a=start?start.product:product(thumb),b=target.box?target.box():{x:stage.x+stage.w/2-a.w/2,y:stage.y+Math.min(stage.h,innerHeight)/2-a.h/2,w:a.w,h:a.h};
      const fly=open?pic.fly(a,b):pic.fly(b,a);
      flight.push(drive(bg,ms,t=>{panel(t);fly(t)}));
      if(!target.box)open?fade(pic.el,1,0,.05,.4):fade(pic.el,0,1,.55,.9);
      thumb.style.visibility='hidden';
      hide(target,true);
      // The picture underneath is decoded by the time the travelling one lets go.
      if(open&&target.picture?.decode)flight.push({finished:target.picture.decode().catch(()=>{}),cancel(){},reverse(){},finish(){}});
      done=()=>{
        hide(target,false);thumb.style.visibility='';
        if(target.orbit&&!target.orbit.classList.contains('ready')){extras.splice(extras.indexOf(pic.el),1);pic.hold(target.orbit)}
      };
    }
    for(const s of ['.ih','.ip','.next'])open?fade(item.querySelector(s),0,1,.58,.88):fade(item.querySelector(s),1,0,0,.22);
  }
  M.busy(ms);
  const mine=page;
  Promise.all(flight.map(a=>a.finished)).then(()=>{
    if(page!==mine)return;
    if(mine.closing){finishClose();return}
    done();
    extras.forEach(el=>el.remove());
    flight.forEach(a=>a.cancel());
    item.classList.remove('flying');
    mine.flight=null;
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
    const go=()=>{
      const start={card:rect(button),product:product(button.querySelector('.th'))};
      closePage(true);
      next.scrollIntoView({block:'center',behavior:'instant'});
      try{history.replaceState({opened:next.id},'','#'+next.id)}catch{}
      openPage(next,start);
    };
    if(M.still.matches||mode==='slide')return go();
    const rest=[item.querySelector('.ih'),item.querySelector('.ip'),label,...button.querySelectorAll('span,em,.pm')].map(el=>run(el,[{opacity:1},{opacity:0}],{duration:M.fast,easing:'linear'}));
    rest[0].onfinish=()=>{go();rest.forEach(a=>a.cancel())};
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
  // The browser's Back button or a swipe from the edge closes the page too.
  try{history.pushState({opened:item.id},'','#'+item.id)}catch{}
  openPage(item);
  return true;
}
// --- Experience entries: always open in place, because they are short text ----
// Opening: the rows below slide clear, then the bullets fade in where they belong.
// Closing: the bullets fade out, then the rows slide back. Text never shows through moving text.
let rowFlight=null;
function row(details){
  rowFlight?.();
  const body=details.querySelector('.xb'),li=details.closest('li'),open=!details.open;
  if(M.still.matches){details.open=open;return true}
  const below=[];
  for(let el=li;el&&el.id!=='about';el=el.parentElement)for(let n=el.nextElementSibling;n;n=n.nextElementSibling)if(!(el.matches('.cols>div')&&innerWidth>940))below.push(n);
  below.push(document.getElementById('contact'));
  const list=[];
  let over=false;
  const mine=rowFlight=()=>{rowFlight=null;over=true;list.forEach(a=>a.cancel());details.classList.remove('closing');details.open=open};
  const slide=ms=>{
    const before=below.map(el=>el.getBoundingClientRect().top);
    details.open=open;
    const after=below.map(el=>el.getBoundingClientRect().top);
    below.forEach((el,i)=>{const by=before[i]-after[i];if(Math.abs(by)>.5)list.push(run(el,[{transform:'translateY('+by+'px)'},{transform:'none'}],{duration:ms,fill:'backwards',easing:TRAVEL}))});
  };
  const end=()=>Promise.all(list.map(a=>a.finished)).then(()=>{if(!over)mine()}).catch(()=>{});
  if(open){
    slide(340);
    list.push(run(body,[{opacity:0},{opacity:1}],{duration:160,delay:290,easing:'linear'}));
    end();
  }else{
    details.classList.add('closing');
    const out=run(body,[{opacity:1},{opacity:0}],{duration:100,easing:'linear'});
    list.push(out);
    out.finished.then(()=>{if(over)return;slide(300);end()}).catch(()=>{});
  }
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
  if(byTap){byTap=false;return}
  if(page)closePage();
});
addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('.lb-x.on,.orbit.expanded'))return;
  if(page)leave();
});

addEventListener('DOMContentLoaded',()=>{
  // Load the pictures the products land on, so the first opening can measure them.
  for(const img of document.querySelectorAll('.overview,.other .im:first-child img,.other img'))img.loading='eager';
  for(const img of document.querySelectorAll('.ib .th'))img.complete&&img.naturalWidth?sprite(img):img.addEventListener('load',()=>sprite(img),{once:true});
  const bar=document.createElement('div');
  bar.className='switch';bar.setAttribute('role','group');bar.setAttribute('aria-label','Opening animation');
  for(const [key,name] of [['grow','1 Grow'],['slide','2 Slide']]){
    const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('aria-pressed',key===mode);
    b.onclick=()=>{
      if(key===mode)return;
      if(page)closePage(true);
      M.land();rowFlight?.();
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
