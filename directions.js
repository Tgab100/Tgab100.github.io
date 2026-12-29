// Three ways to open a project card, to try side by side.
//   grow   the card becomes the project's own page, and the product travels with it
//   slide  its page slides in from the right, over the list
//   place  it opens where it is, and the product moves down into its stage
window.Directions=(()=>{
'use strict';
const root=document.documentElement,M=Motion;
const OPEN=460,CLOSE=360;
let mode='grow';
try{mode=localStorage.getItem('opening')||mode}catch{}
if(!['grow','slide','place'].includes(mode))mode='grow';
root.dataset.open=mode;
const rect=el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
const run=(el,frames,o)=>el.animate(frames,{easing:M.glide,fill:'both',...o});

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
  if(overview&&chapter.id!=='button')return {stage:overview.parentElement,picture:overview,box:()=>product(overview)};
  if(overview)return {stage:overview.parentElement};
  const build=find('[data-build=falcon] img');
  if(build)return {stage:build.closest('.comparison'),picture:build,box:()=>product(build)};
  const tile=find('.other img');
  if(tile)return {stage:tile.parentElement,picture:tile,box:()=>product(tile)};
  return {};
}
const seen=b=>b&&b.y<innerHeight&&b.y+b.h>0;

// One picture that travels from box a to box b (boxes are the product, not the file).
function actor(img,parent){
  const el=new Image(),b=solid(img);
  el.src=img.currentSrc||img.src;el.alt='';el.className='actor';el.decoding='sync';
  parent.append(el);
  // CSS size is the largest it will be, so it is only ever scaled down.
  const ratio=img.naturalHeight/img.naturalWidth;
  return {el,fly(from,to,ms){
    const width=Math.max(from.w,to.w)/(b[2]-b[0]);
    el.style.width=width+'px';el.style.height=width*ratio+'px';
    const at=q=>{const k=q.w/(b[2]-b[0])/width;return 'translate('+(q.x-b[0]*width*k)+'px,'+(q.y+q.h/2-(b[1]+b[3])/2*width*ratio*k)+'px) scale('+k+')'};
    this.to=at(to);
    return run(el,[{transform:at(from)},{transform:at(to)}],{duration:ms});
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
  if(open&&mode!=='place')header.setAttribute('aria-label','Close '+header.querySelector('span').textContent);
  else header.removeAttribute('aria-label');
  panel.inert=!open;panel.hidden=!open;
}
function openPage(item,start){
  const slot=item.cloneNode(false),card=item.querySelector('.ih').cloneNode(true);
  slot.removeAttribute('id');slot.className='it slot';slot.inert=true;slot.style.cssText='--tint:'+getComputedStyle(item).getPropertyValue('--tint')+';--soft:'+getComputedStyle(item).getPropertyValue('--soft');
  card.querySelector('.ib').removeAttribute('aria-controls');
  slot.append(card);item.before(slot);
  item.classList.add('sheet');
  state(item,true);item.scrollTop=0;
  others(item).forEach(el=>{if(el!==slot)el.inert=true});
  M.lock(true);
  page={item,slot,start};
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
  const {item,slot,extras=[]}=page;
  extras.forEach(el=>el.remove());
  page.flight?.forEach(a=>a.cancel());
  item.classList.remove('sheet','flying');
  item.querySelectorAll('.in-flight').forEach(el=>el.classList.remove('in-flight'));
  item.querySelectorAll('.held,.next').forEach(el=>el.remove());
  state(item,false);
  slot.remove();
  others(item).forEach(el=>el.inert=false);
  const back=page.item;page=null;
  M.lock(false);
  back.querySelector('.ib').focus({preventScroll:true});
}
// If this browser drops frames while carrying the picture, later pages arrive with a plain slide instead.
let plain=false;
function pace(ms){
  let last=0,long=0;const end=performance.now()+ms;
  requestAnimationFrame(function tick(t){
    if(last&&t-last>50)long++;
    last=t;
    if(performance.now()<end)requestAnimationFrame(tick);else if(long>2)plain=true;
  });
}
function travel(open){
  const {item,slot}=page,ms=open?OPEN:CLOSE;
  if(M.still.matches){if(!open)finishClose();return}
  const flight=page.flight=[],extras=page.extras=[];
  const go=(el,a,b,o={})=>{const an=run(el,open?[a,b]:[b,a],{duration:ms,...o});flight.push(an);return an};
  const add=(className,parent=document.body)=>{const el=document.createElement('div');el.className=className;parent.append(el);extras.push(el);return el};
  let done=()=>{};
  if(open)page.slides=mode==='slide'||plain;   // it leaves the way it came
  if(page.slides){
    // Arrive with the product already on its stage, not a loading ring.
    const target=open&&landing(item);
    if(target?.orbit&&!target.orbit.classList.contains('ready')){
      const pic=actor(slot.querySelector('.th'),item),b=target.box();
      pic.fly(b,b,0).finish();pic.hold(target.orbit);
    }
    go(item,{transform:'translateX(100%)'},{transform:'none'});
    for(const el of others(item))go(el,{transform:'none'},{transform:'translateX(-24vw)'});
    go(add('dim'),{opacity:0},{opacity:.32});
  }else{
    item.classList.add('flying');
    // From the card in the list, or from its copy at the foot of the project before it.
    const start=open&&page.start,small=slot.querySelector('.ib'),thumb=slot.querySelector('.th'),target=landing(item);
    const from=start?start.card:rect(small),panel=item.querySelector('.ip');
    const stage=target.stage&&rect(target.stage),travels=seen(stage);
    go(add('backing'),{opacity:start?1:0},{opacity:1},{duration:ms*.7});
    slot.style.visibility='hidden';
    if(travels){
      const bg=add('actor-stage',item),px=v=>v+'px';
      const size=r=>({left:px(r.x),top:px(r.y),width:px(r.w),height:px(Math.min(r.h,innerHeight*1.2))});
      go(bg,size(from),size(stage));
      // It lets go before the end, so what stands on the real stage is already there.
      go(bg,{opacity:1},{opacity:0},open?{duration:ms*.45,delay:ms*.55}:{duration:ms*.2});
      const pic=actor(thumb,item);extras.push(pic.el);
      const a=start?start.product:product(thumb),b=target.box?target.box():{x:stage.x+stage.w/2-a.w/2,y:stage.y+Math.min(stage.h,innerHeight)/2-a.h/2,w:a.w,h:a.h};
      flight.push(open?pic.fly(a,b,ms):pic.fly(b,a,ms));
      if(!target.box)go(pic.el,{opacity:1},{opacity:0},{duration:ms*.5,delay:open?ms*.3:ms*.2});
      hide(target,true);
      done=()=>{
        hide(target,false);
        if(target.orbit&&!target.orbit.classList.contains('ready')){extras.splice(extras.indexOf(pic.el),1);pic.hold(target.orbit)}
      };
    }
    go(panel,{opacity:0},{opacity:1},open?{duration:M.base,delay:ms*.45,easing:M.enter}:{duration:M.fast,easing:'linear'});
    // The title rides along to the top of the page.
    for(const s of ['.ib span','.ib em']){
      const el=item.querySelector(s),first=slot.querySelector(s);
      const a=start?start[s]:rect(first),b=rect(el),k=parseFloat(getComputedStyle(first).fontSize)/parseFloat(getComputedStyle(el).fontSize);
      el.style.transformOrigin='0 0';
      go(el,{transform:'translate('+(a.x-b.x)+'px,'+(a.y-b.y)+'px) scale('+k+')'},{transform:'none'});
    }
    go(item.querySelector('.pm'),{opacity:0},{opacity:1},{duration:ms*.6});
  }
  M.busy(ms);
  if(!page.slides)pace(ms);
  const mine=page;
  Promise.all(flight.map(a=>a.finished)).then(()=>{
    if(page!==mine)return;
    if(mine.closing){finishClose();return}
    done();
    extras.forEach(el=>el.remove());
    flight.forEach(a=>a.cancel());
    item.classList.remove('flying');slot.style.visibility='';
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
      for(const s of ['.ib span','.ib em'])start[s]=rect(box.querySelector(s));
      closePage(true);
      next.scrollIntoView({block:'center',behavior:'instant'});
      try{history.replaceState({opened:next.id},'','#'+next.id)}catch{}
      openPage(next,start);
    };
    if(M.still.matches||mode==='slide'||plain)return go();
    const rest=[item.querySelector('.ih'),item.querySelector('.ip'),label].map(el=>run(el,[{opacity:1},{opacity:0}],{duration:M.fast,easing:'linear'}));
    rest[0].onfinish=()=>{go();rest.forEach(a=>a.cancel())};
  });
}
// A link such as #falcon opens its project straight away, already on the right part.
function link(item){
  if(mode==='place')return false;
  if(page?.item!==item){
    if(page)closePage(true);
    item.scrollIntoView({block:'center',behavior:'instant'});
    openPage(item);page.flight?.forEach(a=>a.finish());
  }
  return true;
}

// In place: the card keeps its spot and the page moves only as far as it must.
let carried=null;
function inPlace(item){
  const header=item.querySelector('.ib'),open=header.getAttribute('aria-expanded')!=='true',thumb=header.querySelector('.th');
  const top=header.getBoundingClientRect().top;
  carried?.();
  let a=open?product(thumb):null,b=null,target=open?null:landing(item);
  if(!open&&target.box)a=target.box();
  Motion.cards([item],open,()=>{header.setAttribute('aria-expanded',open);item.querySelector('.ip').inert=!open},()=>{
    let want=top;
    if(open){
      target=landing(item);
      // Bring the whole stage into view if it fits, and never more than that.
      const here=item.getBoundingClientRect().top,stage=target.stage?.getBoundingClientRect();
      if(stage)want=Math.max(76,Math.min(top,innerHeight-90-(Math.min(stage.bottom,stage.top+560)-here)));
    }
    scrollBy({top:item.getBoundingClientRect().top-want,behavior:'instant'});
    b=open?target.box?.():product(thumb);
  });
  // The card's own Expand all button still works on every card, so keep its label right.
  if(M.still.matches||!a||!b||!seen(a)&&!seen(b))return;
  const pic=actor(thumb,document.body);pic.el.style.zIndex=15;
  hide(target,true);thumb.style.visibility='hidden';
  const flight=pic.fly(a,b,open?M.move:M.move*.8);
  carried=()=>{
    carried=null;hide(target,false);thumb.style.visibility='';
    if(open&&target.orbit&&!target.orbit.classList.contains('ready')&&pic.el.isConnected&&flight.playState==='finished')pic.hold(target.orbit);
    else pic.el.remove();
  };
  const mine=carried;
  flight.onfinish=()=>{if(carried===mine)mine()};
}

function project(item){
  if(mode==='place'){inPlace(item);return true}
  if(page){leave();return true}
  // The browser's Back button or a swipe from the edge closes the page too.
  try{history.pushState({opened:item.id},'','#'+item.id)}catch{}
  openPage(item);
  return true;
}
// --- Experience entries: always open in place, because they are short text ----
// In place: everything below slides on one clock and the bullets arrive one after another, already laid out.
let rowFlight=null;
function row(details){
  rowFlight?.();
  const body=details.querySelector('.xb'),li=details.closest('li'),open=!details.open||details.classList.contains('closing');
  const below=[];
  for(let el=li;el&&el.id!=='about';el=el.parentElement)for(let n=el.nextElementSibling;n;n=n.nextElementSibling)if(!(el.matches('.cols>div')&&innerWidth>940))below.push(n);
  below.push(document.getElementById('contact'));
  const before=below.map(el=>el.getBoundingClientRect().top);
  if(open)details.open=true;
  const h=body.offsetHeight+parseFloat(getComputedStyle(body).marginBottom);
  if(!open){details.classList.add('closing');body.style.position='absolute';body.style.width=body.offsetWidth+'px'}
  if(M.still.matches){if(!open){body.style.cssText='';details.classList.remove('closing');details.open=false}return true}
  li.style.position='relative';
  const ms=open?M.move*.8:M.move*.65,list=[];
  const after=below.map(el=>el.getBoundingClientRect().top);
  below.forEach((el,i)=>{const by=before[i]-after[i];if(Math.abs(by)>.5)list.push(run(el,[{transform:'translateY('+by+'px)'},{transform:'none'}],{duration:ms,fill:'backwards'}))});
  const bullets=[...body.children];
  if(open){
    list.push(run(body,[{clipPath:'inset(0 0 '+h+'px)'},{clipPath:'inset(0)'}],{duration:ms}));
    bullets.forEach((el,i)=>list.push(run(el,[{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],{duration:M.base*1.2,delay:50+i*40,easing:M.enter})));
  }else list.push(run(body,[{clipPath:'inset(0)',opacity:1},{clipPath:'inset(0 0 '+h+'px)',opacity:0}],{duration:ms}));
  rowFlight=()=>{
    rowFlight=null;list.forEach(a=>a.cancel());body.style.cssText='';li.style.position='';
    if(!open){details.classList.remove('closing');details.open=false}
  };
  const mine=rowFlight;
  Promise.all(list.map(a=>a.finished)).then(()=>{if(rowFlight===mine)mine()}).catch(()=>{});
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
  const bar=document.createElement('div');
  bar.className='switch';bar.setAttribute('role','group');bar.setAttribute('aria-label','Opening animation');
  for(const [key,name] of [['grow','1 Grow'],['slide','2 Slide'],['place','3 In place']]){
    const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('aria-pressed',key===mode);
    b.onclick=()=>{
      if(key===mode)return;
      if(page)closePage(true);
      carried?.();M.land();rowFlight?.();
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
