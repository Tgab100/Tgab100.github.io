// Opening a project: the card opens into the project's own page and its product travels to its place there.
// Opening an experience entry: the rows below move down and uncover its text.
window.Directions=(()=>{
'use strict';
const root=document.documentElement,M=Motion;
const OPEN=460,CLOSE=580,EDGE=96;
const WASH=.34;      // closing: the share of the time in which the page turns into the card's own panel
const TRAVEL='cubic-bezier(.36,0,.1,1)';      // the product: eases out of its card and into its place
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
    if(!orbit.homeBox)return {stage:orbit};
    const box=()=>{const r=rect(orbit),b=orbit.homeBox();return {x:r.x+orbit.clientLeft+b.x,y:r.y+orbit.clientTop+b.y,w:b.w,h:b.h}};
    return orbit.matches('.moved,.exploding,.stills')?{stage:orbit,rest:box}:{stage:orbit,orbit,box};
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
const others=item=>[...document.querySelectorAll('.nav,.grid-head,.ihd,.it,.hd2,.num,.nums,.peek,.bar,.others,#about,#contact')].filter(el=>el!==item);
function state(item,open){
  const header=item.querySelector('.ib'),panel=item.querySelector('.ip');
  header.setAttribute('aria-expanded',open);
  // On its own page the circle is a close button; the heading still names the project.
  if(open)header.setAttribute('aria-label','Close '+header.querySelector('span').textContent);
  else header.removeAttribute('aria-label');
  panel.inert=!open;panel.hidden=!open;
}
function openPage(item,start,centered){
  hold=null;
  const under=page;     // the project it was opened from stays behind it until it has arrived
  const real=item.querySelector('.ib .th');
  // Everything is measured on the card itself, before anything changes.
  const card=item.querySelector('.ib');
  start??={card:rect(card),product:product(real),words:words(card)};
  // Where the list stands behind the page: as it was left, or on this project's card if it was reached from another.
  const home=under||centered?null:Math.max(0,scrollY);
  const slot=item.cloneNode(false),head=item.querySelector('.ih').cloneNode(true);
  slot.removeAttribute('id');slot.className='it slot';slot.inert=true;slot.style.cssText='--tint:'+getComputedStyle(item).getPropertyValue('--tint')+';--soft:'+getComputedStyle(item).getPropertyValue('--soft');
  head.querySelector('.ib').removeAttribute('aria-controls');
  slot.append(head);
  const extra=item.querySelector(':scope>.picker');if(extra)slot.append(extra.cloneNode(true));
  // The list keeps the picture that is already on screen, and the page takes the copy.
  const copy=head.querySelector('.th');real.replaceWith(copy);head.querySelector('.ib').prepend(real);
  item.before(slot);
  item.classList.add('sheet');
  under?.item.classList.add('under');
  item.inert=false;state(item,true);item.scrollTop=0;
  others(item).forEach(el=>{if(el!==slot)el.inert=true});
  M.lock(true);
  page={item,slot,start,real,copy,under,home};
  addNext(item);shade(item);
  travel(true);
}
function closePage(quick){
  if(!page)return;
  if(page.flight){
    if(page.closing)return;
    if(page.under){page.leaving=true;return}      // wait for the landing, then close
    page.closing=true;page.flight.forEach(a=>a.reverse());return;     // tapped again on the way: turn round
  }
  place(page);
  if(quick||M.still.matches){finishClose(page);return}
  page.closing=true;travel(false);
}
// Put the list where it belongs while the page still covers it, and keep it there: going back in the
// history can make the browser scroll it, at a moment of the browser's own choosing.
let hold=null;
function place(p){
  const r=p.slot.getBoundingClientRect(),y=p.home??scrollY+r.top-(innerHeight-r.height)/2,locked=root.style.overflow;
  root.style.overflow='';
  scrollTo({top:Math.max(0,y),behavior:'instant'});
  root.style.overflow=locked;
  hold=Math.max(0,scrollY);
}
addEventListener('scroll',()=>{if(hold!==null&&Math.abs(scrollY-hold)>1)scrollTo({top:hold,behavior:'instant'})});
for(const type of ['pointerdown','touchstart','wheel','keydown'])addEventListener(type,()=>{if(!page)hold=null},{capture:true,passive:true});
// The page fades out under its heading as it scrolls, and only once there is something to hide.
function shade(item){
  const set=()=>item.style.setProperty('--under',Math.min(1,item.scrollTop/40).toFixed(2));
  item.onscroll=set;set();
}
// The one movement nobody asks for: once per visit, after the page has landed and the model is drawn,
// it comes apart to show how it is built. Any touch, key or scroll before then calls it off.
function unveil(p,orbit){
  if(M.still.matches)return;
  const off=new AbortController(),stop=()=>{off.abort();clearInterval(watch)};
  for(const type of ['pointerdown','touchstart','keydown','wheel','scroll'])document.addEventListener(type,stop,{capture:true,passive:true,signal:off.signal});
  let calm=0,left=80;
  const watch=setInterval(()=>{
    if(page!==p||p.flight||!left--)return stop();
    if(!orbit.matches('.ready')||orbit.querySelector('.held'))return;
    if(++calm<5)return;
    stop();orbit.comeApart();
  },100);
}
function finishClose(p){
  const {item,slot,real,copy,extras=[]}=p;
  extras.forEach(el=>el.remove());
  p.flight?.forEach(a=>a.cancel());
  item.classList.remove('sheet','flying','under','scrolled');
  item.style.clipPath='';item.onscroll=null;
  item.querySelectorAll('.in-flight,.clear,.lift,.covered').forEach(el=>el.classList.remove('in-flight','clear','lift','covered'));
  item.querySelectorAll('.held,.next').forEach(el=>el.remove());
  item.querySelectorAll('.orbit').forEach(el=>el.rest?.());
  state(item,false);
  // A picture that drifts with the scroll loses its place for one frame when it is put back, because its
  // scroll animation starts over. Until that runs again it keeps the place it had.
  const drift=getComputedStyle(real).translate;
  if(drift&&drift!=='none'){
    real.style.translate=drift;
    let n=4;const free=()=>--n?requestAnimationFrame(free):real.style.translate='';
    requestAnimationFrame(free);
  }
  copy.replaceWith(real);
  slot.remove();
  document.querySelector('.nav')?.classList.remove('over');
  M.lock(false);
  if(p===page&&hold!==null){
    if(Math.abs(scrollY-hold)>1)scrollTo({top:hold,behavior:'instant'});
    setTimeout(()=>{if(!page)hold=null},500);
  }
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
  box.className=card.closest('.next.back')?'words back':'words';box.style.width=r.w+'px';box.style.height=r.h+'px';box.inert=true;
  box.append(copy);
  // Buttons that stand on the card but outside its own button go with the words.
  const extra=!card.closest('.next')&&card.closest('.it')?.querySelector(':scope>.picker');if(extra)box.append(extra.cloneNode(true));
  return box;
}
function travel(open){
  const {item,slot,under}=page,ms=open?OPEN:CLOSE;
  if(M.still.matches){if(open){if(under)finishClose(under)}else finishClose(page);return}
  const flight=page.flight=[],extras=page.extras=[];
  const go=(el,a,b,o={})=>{const an=run(el,open?[a,b]:[b,a],{duration:ms,...o});flight.push(an);return an};
  const add=(className,parent=document.body)=>{const el=document.createElement('div');el.className=className;parent.append(el);extras.push(el);return el};
  // The card itself opens into the page. Its edges move out over the list, uncovering the finished page,
  // while the product travels to its place. Nothing is ever empty, and old and new words never overlap.
  const start=open?page.start:null,thumb=page.real,target=landing(item),button=slot.querySelector('.ib');
  const card=start?start.card:rect(button),full={x:0,y:0,w:innerWidth,h:innerHeight},round=parseFloat(getComputedStyle(button).borderRadius)||0;
  const stage=target.stage?rect(target.stage):{...card,y:-card.h},lift=target.stage&&(target.stage.closest('.product,.render-stage')||target.stage);
  // Closing from further down the page, the stage is out of sight. Then whatever is on screen turns into the card.
  const away=!open&&(!target.stage||stage.y+stage.h*.55<0);
  if(away)Object.assign(stage,full);
  item.classList.add('flying');
  item.classList.toggle('scrolled',item.scrollTop>4);
  if(open)target.orbit?.classList.add('landed');
  // A card that is partly under the menu bar leaves from under it and goes back under it.
  const menu=document.querySelector('.nav'),bar=menu&&rect(menu),tucked=bar&&!under&&bar.y+bar.h>0&&card.y<bar.y+bar.h;
  if(tucked)menu.classList.add('over');
  // Shares of the journey, counted from the card: when each part goes and comes.
  const fade=(el,from,to,at,end)=>{const an=run(el,open?[{opacity:from},{opacity:to}]:[{opacity:to},{opacity:from}],
    {duration:ms*(end-at),delay:ms*(open?at:1-end),easing:'linear'});flight.push(an)};
  if(tucked)fade(menu,1,0,0,.3);
  go(add('dim'),{opacity:0},{opacity:.32},{easing:'linear'});
  // Both sides of the moving edge dissolve into white, so it never cuts a line of text.
  // On a wide screen its sides and corners are soft too; on a phone they start at the screen's edge.
  const sides=Math.max(card.x,innerWidth-card.x-card.w)>48,at4=sides?['top','bottom','left','right']:['top','bottom'];
  const outer=at4.map(k=>add('edge-out '+k)),inner=at4.map(k=>add('edge-in '+k,item)),corners=sides?[0,1,2,3].map(()=>add('edge-out corner')):[];
  if(item.classList.contains('scrolled'))fade(item.querySelector('.ih'),0,1,away?.6:.75,1);
  const bg=add('actor-stage',item),text=start?start.words:words(button);
  // On the way back the words come in while the panel settles, so nothing is left for the last frames.
  bg.append(text);open?fade(text,1,0,0,.24):fade(text,1,0,.1,.5);
  const pic=actor(thumb,item);extras.push(pic.el);
  const a=start?start.product:product(thumb);
  const at=!away&&(target.box||target.rest),b=at?at():{x:stage.x+stage.w/2-a.w/2,y:stage.y+stage.h/2-a.h/2,w:a.w,h:a.h};
  const fly=pic.fly(a,b),glow=getComputedStyle(button).getPropertyValue('--model-center').match(/[\d.]+/g).map(Number);
  if(pic.shadow&&target.box&&!away)fade(pic.shadow,1,0,.35,.9);
  // An open or turned model turns into its closed picture as it sets off, so the product is never missing.
  // Closing, the whole page first turns into the card's own colored panel, wherever it was left, and only that panel shrinks.
  if(!open)fade(bg,1,0,1-WASH,1);
  if(away)fade(pic.el,1,0,.52,.8);
  else if(!target.box){const [from,to]=target.rest?[.72,.98]:open?[.1,.4]:[.3,.62];fade(pic.el,1,0,from,to);if(open)fade(bg,1,0,.6,.95);
    if(target.rest)for(const el of target.stage.querySelectorAll('canvas,.part-layer'))fade(el,0,1,.8,1)}
  else{if(open){target.stage.classList.add('clear');lift.classList.add('lift')}hide(target,true)}
  // Labels and buttons on the stage come with the page around them, and go before the product leaves.
  if(lift&&!away)for(const el of lift.querySelectorAll('.results,.orbit-controls,.orbit-tools,.effects,.orbit:not(.interacted) .drag-hint')){
    fade(el,0,el.matches('.drag-hint')?.8:1,open?.35:.75,open?.75:1);
    // Safari shows the first frame before a delayed fade takes hold.
    if(open){el.style.opacity=0;requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{el.style.opacity=''})))}
  }
  // Once the panel covers it, the page's own stage is taken away, so it can't show beside the panel.
  const covered=open?-1:1-travelCurve(WASH),panel=open?stage:full;
  flight.push(drive(bg,ms,at=>{
    const t=open?at:1-at,q=mix(card,panel,t),c=mix(card,full,t);
    for(const [k,name] of [['x','left'],['y','top'],['w','width'],['h','height']])bg.style[name]=q[k]+'px';
    bg.style.setProperty('--at',t*100+'%');
    bg.style.setProperty('--model-center',glow[0]+(50-glow[0])*t+'% '+(glow[1]+(45-glow[1])*t)+'%');
    item.style.clipPath='inset('+c.y+'px '+(innerWidth-c.x-c.w)+'px '+(innerHeight-c.y-c.h)+'px '+c.x+'px round '+round*(1-t)+'px)';
    // The soft edge is absent while the card is a card, and gone again once the page fills the screen.
    // Closing, it thins out all the way, because the panel's own color travels and not a black page.
    const soft=Math.max(0,Math.min(1,open?t*7:t*.9,(1-t)*6)),out=EDGE*2/3,cut=sides?EDGE/3:0;
    const place=(el,o,x,y,sx=1,sy=1)=>{el.style.opacity=o;el.style.transform='translate('+x+'px,'+y+'px) scale('+sx+','+sy+')'};
    outer.forEach((el,k)=>k<2?place(el,soft,c.x+cut,k?c.y+c.h-EDGE/3:c.y-out,(c.w-2*cut)/innerWidth)
      :place(el,soft,k<3?c.x-out:c.x+c.w-EDGE/3,c.y+cut,1,(c.h-2*cut)/innerHeight));
    corners.forEach((el,k)=>place(el,soft,k%2?c.x+c.w+out:c.x-out,k>1?c.y+c.h+out:c.y-out,k%2?-1:1,k>1?-1:1));
    // Inside, it stays until the card has closed, so no sliver of the page shows beside the panel.
    const stay=Math.min(1,(1-t)*6);
    inner.forEach((el,k)=>k<2?place(el,stay,0,k?c.y+c.h-EDGE:c.y):place(el,stay,k<3?c.x:c.x+c.w-EDGE,0));
    if(target.stage)target.stage.classList.toggle('covered',t<covered);
    fly(t);
  }));
  // The picture underneath is decoded by the time the travelling one lets go.
  if(open&&target.picture?.decode)flight.push({finished:target.picture.decode().catch(()=>{}),cancel(){},reverse(){},finish(){}});
  const done=()=>{
    item.style.clipPath='';
    target.stage?.classList.remove('clear');lift?.classList.remove('lift');hide(target,false);
    if(target.orbit){extras.splice(extras.indexOf(pic.el),1);pic.hold(target.orbit)}
  };
  M.busy(ms);
  const mine=page;
  Promise.all(flight.map(a=>a.finished)).then(()=>{
    if(page!==mine)return;
    if(mine.closing){finishClose(mine);return}
    done();
    extras.forEach(el=>el.remove());
    flight.forEach(a=>a.cancel());
    item.classList.remove('flying');menu?.classList.remove('over');
    mine.flight=null;
    if(mine.under){finishClose(mine.under);mine.under=null}
    if(mine.leaving)closePage();
    else if(target.orbit)unveil(mine,target.orbit);
  }).catch(()=>{});
}

// The next project's card stands at the foot of the page and opens with the same gesture.
function addNext(item){
  const all=[...document.querySelectorAll('.acc .it:not(.slot)')],at=all.indexOf(item)+1,last=at===all.length,next=all[at%all.length];
  const box=document.createElement('div'),label=document.createElement('p'),card=next.querySelector('.ih').cloneNode(true);
  box.className=last?'next back':'next';label.textContent=last?'Back to the first project':'Next project';
  const look=getComputedStyle(next);
  for(const v of ['--tint','--soft'])card.style.setProperty(v,look.getPropertyValue(v));
  const button=card.querySelector('.ib');button.removeAttribute('aria-controls');button.removeAttribute('aria-label');button.removeAttribute('aria-expanded');button.setAttribute('aria-expanded','false');
  box.append(label,card);item.append(box);
  button.addEventListener('click',()=>{
    if(!page||page.flight)return;
    const start={card:rect(button),product:product(button.querySelector('.th')),words:words(button)};
    try{history.replaceState({opened:next.id},'','#'+next.id)}catch{}
    openPage(next,start);
  });
}
// A link such as #falcon opens its project straight away, already on the right part.
function link(item){
  if(page?.item!==item){
    if(page)closePage(true);
    item.scrollIntoView({block:'center',behavior:'instant'});
    openPage(item,null,true);page.flight?.forEach(a=>a.finish());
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
// --- Experience entries: open in place ---------------------------------------
// The page takes its final layout at once. Then everything below is moved back to where it was and
// glides home, over the bullets, which are already in place. Only transforms run, all on one timing,
// so the browser slides finished pictures and never repaints text on the way.
const EASE='cubic-bezier(.32,.72,0,1)';          // leaves at once and settles softly, like an iPhone sheet
let rowFlight=null;
function row(details){
  if(rowFlight?.details===details){rowFlight.turn();return true}
  rowFlight?.end();
  const body=details.querySelector('.xb'),li=details.closest('li'),open=!details.open;
  if(M.still.matches){details.open=open;return true}
  // Whole blocks where possible, and single rows only in the list that holds this entry.
  const moving=[...document.querySelectorAll('.others,.about>*,.cols>div>*,#contact')].filter(el=>!el.contains(li)).concat([...li.parentElement.children].filter(el=>el!==li));
  const tops=()=>moving.map(el=>el.getBoundingClientRect().top);
  const before=tops(),was=li.getBoundingClientRect();
  if(open)details.open=true;
  const tall=body.getBoundingClientRect().height+parseFloat(getComputedStyle(body).marginBottom);
  // Closing: the row is already short, and its bullets hang out below it until they are covered.
  const hang=-body.getBoundingClientRect().height+'px';
  if(!open)details.open=false;
  const after=tops(),now=li.getBoundingClientRect();
  if(!open){details.open=true;body.style.marginBottom=hang}
  // Longer entries get a little more time, so no row ever races across the screen.
  const ms=Math.min(620,360+tall*.45),timing={duration:ms,easing:EASE,fill:'backwards'};
  // Even a block that stays put takes part, which keeps it in front of the blank sheet.
  const list=[],slide=(el,by)=>list.push(el.animate([{transform:'translateY('+by+'px)'},{transform:'none'}],timing));
  moving.forEach((el,k)=>slide(el,before[k]-after[k]));
  // Near the end of the page there may be less left to scroll, so the entry itself can move too.
  slide(li,was.top-now.top);
  // A blank sheet with a soft top edge travels with the rows and hides the bullets.
  const cover=document.createElement('div');cover.className='row-cover';cover.style.height=tall+'px';
  cover.style.top=now.height+'px';li.append(cover);
  slide(cover,open?-tall:tall);
  li.classList.add('sliding');
  details.style.setProperty('--row',ms+'ms');details.style.setProperty('--row-ease',EASE);
  details.classList.toggle('closing',!open);
  let to=open;
  const end=()=>{
    if(rowFlight!==mine)return;
    rowFlight=null;list.forEach(a=>a.cancel());cover.remove();body.style.marginBottom='';
    li.classList.remove('sliding');details.classList.remove('closing');details.open=to;
  };
  const mine=rowFlight={details,end,turn(){to=!to;details.classList.toggle('closing',!to);list.forEach(a=>a.reverse())}};
  Promise.all(list.map(a=>a.finished)).then(end).catch(()=>{});
  return true;
}

// --- Leaving ----------------------------------------------------------------
// The history goes back first, while the page still covers the list. Then the list is put in its place
// and the page closes onto it, so the browser's own scrolling can never show or move the target.
let going=0;
function leave(){
  if(going)return;
  if(!history.state?.opened){closePage();return}
  going=setTimeout(settle,120);
  history.back();
}
function settle(){
  clearTimeout(going);going=0;
  if(page?.flight)hold??=Math.max(0,scrollY);
  closePage();
}
addEventListener('popstate',()=>{
  setTimeout(()=>{if(!page)history.scrollRestoration='auto'},900);
  if(page)settle();
});
addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('.lb-x.on,.orbit.expanded'))return;
  if(page)leave();
});

addEventListener('DOMContentLoaded',()=>{
  for(const img of document.querySelectorAll('.ib .th')){
    // Again each time the card changes its picture, such as another drone picked on it.
    img.addEventListener('load',()=>sprite(img));
    if(img.complete&&img.naturalWidth)sprite(img);
  }
});
return {project,row,link,prepare:sprite};
})();
