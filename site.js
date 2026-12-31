{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const calm=matchMedia('(prefers-reduced-motion: reduce)');

// ---- Closer look: one set of bubbles, one stage -------------------------------------------------
const viewers=new Map();let glide=0;
// The project page on screen, and whether a page is on its way in or out. 3D runs only on a page that has arrived.
let current=null,film=null;
$$('.viewer').forEach(root=>{
  const view=root.dataset.model?Viewer(root):null;
  viewers.set(root,{view,page:root.closest('.page'),bubbles:Bubbles(root,view)});
});
// ---- Part bubbles: a pill grows into a card, the camera goes to the part, the cross brings both back ----
function Bubbles(root,view){
  const panel=$('.panel',root),row=$('.row',root),list=$('.bubs',root),items=$$('.bub',root).map(li=>({li,tip:$('.tip',li),text:$('p',li)})),
    explode=$('.explode',root),shut=$('.shut',root),belt=$('.belt',root),[back,next]=$$('.go-step',root);
  // Beside the open card both arrows stand fully on the screen, with some room to its edge.
  const GAP=8,ARROW=44,PEEK=innerWidth<370?52:58;
  let on=-1,apart=false,size=null,done=0,EDGE=20;
  const phone=()=>inRow(root);
  function measure(){
    const wide=phone()?Math.min(root.clientWidth-2*(PEEK+GAP),440):panel.clientWidth;
    if(phone())EDGE=parseFloat(getComputedStyle(list).paddingLeft);
    root.style.setProperty('--card',wide+'px');
    size={wide,pill:items[0].tip.offsetHeight,w:items.map(b=>Math.ceil($('.face',b.tip).offsetWidth)),h:items.map(b=>b.text.offsetHeight)};
  }
  function paint(){
    const small=phone();
    items.forEach((b,i)=>{
      const open=i===on,arrow=small&&on>=0&&!open;
      b.li.style.width=(open?size.wide:arrow?ARROW:size.w[i])+'px';
      b.li.style.height=(open?size.h[i]:arrow?ARROW:size.pill)+'px';
      b.li.classList.toggle('open',open);b.li.classList.toggle('arrow',arrow);b.li.classList.toggle('far',arrow&&Math.abs(i-on)>1);if(arrow)b.li.classList.toggle('left',i<on);
      b.tip.setAttribute('aria-expanded',open);
    });
    root.classList.toggle('picked',on>=0||apart);root.classList.toggle('close-up',on>=0);root.classList.toggle('apart',apart);
    shut.inert=on<0;
    if(explode){explode.inert=on>=0;explode.setAttribute('aria-pressed',apart);$('b',explode).textContent=apart?'Assemble':'Explode'}
    // Steps are pictures side by side; the whole product is the first one.
    if(belt){belt.style.transform='translateX('+-100*(on+1)+'%)';back.disabled=on<0;next.disabled=on===items.length-1}
  }
  // Phone: the open card stands in the middle. The row slides under one clock with the growing card, so nothing drifts.
  function slide(){
    clearTimeout(done);
    if(!phone()){list.style.transform='';row.classList.remove('held');return}
    if(on>=0){
      row.classList.add('held');
      list.style.transform='translateX('+((root.clientWidth-size.wide)/2-(EDGE+on*(ARROW+GAP))+row.scrollLeft)+'px)';
    }else{
      // Back to the row, with the name that was open in view.
      const was=items.findIndex(b=>b.li===last),left=EDGE+size.w.slice(0,was).reduce((a,w)=>a+w+GAP,0),all=EDGE*2-GAP+size.w.reduce((a,w)=>a+w+GAP,0);
      const from=row.scrollLeft,now=new DOMMatrix(getComputedStyle(list).transform).m41;
      const goal=clamp(left-(root.clientWidth-size.w[was])/2,0,Math.max(0,all-root.clientWidth));
      list.style.transition='none';row.scrollLeft=goal;list.style.transform='translateX('+(now+row.scrollLeft-from)+'px)';list.offsetWidth;
      list.style.transition='';list.style.transform='translateX(0)';
      done=setTimeout(()=>{if(on<0)row.classList.remove('held')},calm.matches?0:480);
    }
  }
  let last=null;
  function set(i,open=false){
    const before=on;on=i;apart=open;if(i>=0)last=items[i].li;
    if(i>=0)panel.dataset.card=size.h[i];
    paint();if(before!==on)slide();
    view?.look(i<0?null:items[i].tip.dataset.id,apart);
  }
  const by=n=>{if(on>=0&&items[on+n])set(on+n)};
  items.forEach((b,i)=>b.tip.addEventListener('click',()=>set(i===on?-1:i)));
  const close=()=>{const b=items[on];if(!b)return;set(-1);b.tip.focus({preventScroll:true})};
  shut.addEventListener('click',close);
  root.addEventListener('keydown',e=>{if(e.key==='Escape'&&on>=0){e.stopPropagation();close()}});
  explode?.addEventListener('click',()=>set(-1,!apart));
  const step=n=>{const i=on+n;if(i>=-1&&i<items.length)set(i)};
  back?.addEventListener('click',()=>step(-1));next?.addEventListener('click',()=>step(1));
  if(belt)swipe($('.steps-view',root),step);
  swipe(row,by);
  const fresh=()=>{
    root.classList.add('still');measure();paint();
    if(on>=0){panel.dataset.card=size.h[on];slide()}else{list.style.transform='';row.classList.remove('held')}
    root.offsetWidth;root.classList.remove('still');
  };
  new ResizeObserver(fresh).observe(root);document.fonts?.ready.then(fresh);fresh();
  return {get on(){return on},get apart(){return apart},reset(){if(on>=0||apart){set(-1);fresh()}}};
}
function swipe(el,done){
  let from=null;
  el.addEventListener('pointerdown',e=>from=[e.clientX,e.clientY]);
  el.addEventListener('pointerup',e=>{if(!from)return;const x=e.clientX-from[0],y=e.clientY-from[1];from=null;if(Math.abs(x)>40&&Math.abs(x)>Math.abs(y)*1.4)done(x<0?1:-1)});
  el.addEventListener('pointercancel',()=>from=null);
}
// Only the model on screen is loaded and drawn.
const live=(v,root)=>v.page===current&&!film&&v.near&&!root.inert;
const draw=(v,root)=>v.view?.show(live(v,root));
const near=new IntersectionObserver(list=>list.forEach(e=>{
  const v=viewers.get(e.target);v.near=e.isIntersecting;draw(v,e.target);
  // Step pictures are fetched before the section arrives, so a quick tap never meets an empty frame.
  if(v.near)$$('.belt img',e.target).forEach(i=>i.loading='eager');
}),{rootMargin:'500px 0px'});
const full=new IntersectionObserver(list=>list.forEach(e=>{
  const v=viewers.get(e.target);v.full=e.isIntersecting;
  v.root=e.target;if(live(v,e.target))hello(v);
}),{threshold:.6});
function hello(v,tries=0){if(!v.view||!v.full||v.page!==current||film)return;if(v.view.ready)setTimeout(()=>v.view.nudge(),350);else if(tries<60)setTimeout(()=>hello(v,tries+1),250)}
viewers.forEach((v,root)=>{near.observe(root);full.observe(root)});

// ---- Several builds share one stage: they slide past, the light stays ---------------------------
$$('.builds').forEach(tabs=>{
  const all=$$('button',tabs),stage=$('#'+tabs.dataset.stage),panes=$$('.viewer',stage);
  let turnNo=0;
  const sets=$$('#'+tabs.dataset.more+' [data-build]'),ride=sets.map(g=>$$('.brief>div,.gal>*,.more-link .btn',g));
  // Everything a build says moves as one block, by the full width of its column, like the model over it.
  const wide=e=>e.matches('.btn')?'100vw':e.matches('.brief>div')?'100% + 2*var(--pad)':'100%';
  // The lists differ in length. What stands below moves up or down on the same clock, so no gap stays and nothing jumps.
  const below=sets.length?[...sets.flatMap(g=>$$('.gal,.more-link',g)),...$$('.shared,.next',tabs.closest('.page'))]:[];
  let shift=[];
  function place(i,cut){
    const spot=()=>below.map(e=>e.getBoundingClientRect().top),was=cut?null:spot();
    shift.forEach(a=>a.cancel());shift=[];
    sets.forEach((g,k)=>{g.classList.toggle('quiet',k!==i);ride[k].forEach(e=>e.style.transform=k===i?'':'translateX(calc('+(k-i)+'*('+wide(e)+')))')});
    if(cut)return;
    const now=spot();
    below.forEach((e,n)=>{const d=was[n]-now[n];if(Math.abs(d)>.5&&!e.closest('.off'))shift.push(e.animate([{translate:'0px '+d+'px'},{translate:'0px 0px'}],{duration:450,easing:'cubic-bezier(.32,.72,0,1)'}))});
  }
  // The stats all drones share stand still. Their numbers count and their icons fill on the clock of the slide, or under the finger.
  const meters=$$('.meter',tabs.closest('.pick')||tabs).map(el=>({el,num:$('i',el),fill:$('.fill',el),waves:$$('.wave',el),of:all.map(b=>+b.dataset[el.dataset.key]),now:0}));
  const put=(m,v)=>{m.now=v;m.num.textContent=Math.round(v);if(m.fill)m.fill.style.transform='scaleX('+v/m.el.dataset.top+')';m.waves.forEach((w,n)=>w.style.opacity=(.28+.72*clamp(v-n,0,1)))};
  // The same curve as the slide.
  const ease=x=>{let a=0,b=1;for(let n=0;n<22;n++){const t=(a+b)/2;3*t*(1-t)*(1-t)*.32+3*t*t*(1-t)*0+t*t*t<x?a=t:b=t}const t=(a+b)/2;return 3*t*(1-t)*(1-t)*.72+3*t*t*(1-t)+t*t*t};
  let count=0;
  function follow(at){cancelAnimationFrame(count);const l=Math.floor(at),r=Math.min(l+1,all.length-1);meters.forEach(m=>{const v=m.of[l]+(m.of[r]-m.of[l])*(at-l);put(m,v)})}
  // The buttons are the same for every drone, so they stand still too. Otherwise they would run through the numbers.
  function hold(i){
    if(!meters.length)return;const W=stage.clientWidth;
    panes.forEach((p,k)=>{const x=new DOMMatrix(getComputedStyle(p).transform).m41,to=(k-i)*W;if(p.style.visibility!=='hidden'&&Math.abs(x-to)>1&&(k===i||Math.abs(x)<W))$$('.explode,.expand,.shut',p).forEach(e=>e.animate([{translate:-x+'px'},{translate:-to+'px'}],{duration:450,easing:'cubic-bezier(.32,.72,0,1)',id:'keep'}))});
  }
  function settle(i,cut){
    if(!cut)hold(i);
    cancelAnimationFrame(count);const from=meters.map(m=>m.now);let t0;
    meters.forEach(m=>m.el.setAttribute('aria-label',m.el.dataset.label+': '+m.of[i]+' '+m.el.dataset.unit));
    const step=t=>{t0??=t;const x=window.__clock??Math.min(1,(t-t0)/450),e=x>=1?1:ease(x);meters.forEach((m,n)=>put(m,from[n]+(m.of[i]-from[n])*e));if(x<1)count=requestAnimationFrame(step)};
    if(cut)meters.forEach(m=>put(m,m.of[i]));else count=requestAnimationFrame(step);
  }
  // The card on the home page shows the build that was picked last, so the same product travels in and out.
  function card(i){
    const from=$('.poster',panes[i])||$('.slide>img',panes[i]),time=all[i].dataset.min;
    $$('.tile[href="#'+tabs.closest('.page').id+'"]').forEach(t=>{
      $('.th',t).src=from.getAttribute('src');
      if(time){const b=document.createElement('b');b.textContent=time+' min';$('.fact',t).replaceChildren(b,' '+all[i].firstChild.textContent+' battery life')}
    });
  }
  function pick(i,first=false){
    const no=++turnNo,cut=first||calm.matches,v=viewers.get(panes[i]);
    all.forEach((b,k)=>{b.setAttribute('aria-selected',k===i);b.tabIndex=k===i?0:-1});
    // The words and photos of the picked build ride in beside its model. The others wait at the side.
    sets.forEach((g,k)=>{g.inert=k!==i;if(k===i)g.classList.remove('off')});
    if(!first)card(i);
    panes.forEach((p,k)=>p.inert=k!==i);panes[i].style.visibility='';
    // A model that is ready is drawn before it slides in. One that isn't is unpacked after the slide; its picture stands in.
    const on=()=>{if(no===turnNo&&v.page===current&&!film){v.view?.show(true);v.full=true;hello(v)}};
    if(cut||v.view?.ready)on();else{v.view?.pull();setTimeout(on,520)}
    // The slide starts once the phone has drawn its first picture, so it never skips the beginning.
    const go=()=>{
      if(no!==turnNo)return;
      tabs.style.setProperty('--i',i);panes.forEach((p,k)=>p.style.transform='translateX('+(k-i)*100+'%)');place(i,cut);settle(i,cut);
      setTimeout(()=>{if(no!==turnNo)return;panes.forEach(p=>{if(p.inert){viewers.get(p).view?.show(false);p.style.visibility='hidden'}});sets.forEach((g,k)=>g.classList.toggle('off',k!==i))},cut?0:520);
    };
    if(cut)go();else requestAnimationFrame(()=>requestAnimationFrame(go));
  }
  all.forEach((b,i)=>{
    b.addEventListener('click',()=>pick(i));
    b.addEventListener('keydown',e=>{const by={ArrowRight:1,ArrowLeft:-1}[e.key];if(by){const n=(i+by+all.length)%all.length;pick(n);all[n].focus()}});
  });
  // The white thumb follows a finger along the tabs and settles on the nearest one. A quick flick always moves one on.
  let drag=null,skip=false;const last=all.length-1,at=()=>all.findIndex(b=>b.getAttribute('aria-selected')==='true');
  tabs.addEventListener('pointerdown',e=>{if(!e.button){skip=false;drag={x:e.clientX,y:e.clientY,i:at(),w:all[0].offsetWidth,on:false}}});
  addEventListener('pointermove',e=>{
    if(!drag)return;const x=e.clientX-drag.x;
    if(!drag.on){if(Math.abs(x)<8||Math.abs(x)<Math.abs(e.clientY-drag.y))return;drag.on=true;tabs.classList.add('dragged')}
    const to=clamp(drag.i+x/drag.w,0,last);tabs.style.setProperty('--i',to);follow(to);
  });
  const drop=e=>{
    if(!drag)return;const d=drag,x=e.clientX-d.x;drag=null;if(!d.on)return;
    skip=true;tabs.offsetWidth;tabs.classList.remove('dragged');
    const near=Math.round(d.i+x/d.w);pick(e.type==='pointercancel'?d.i:clamp(near===d.i&&Math.abs(x)>28?d.i+Math.sign(x):near,0,last));
  };
  addEventListener('pointerup',drop);addEventListener('pointercancel',drop);
  tabs.addEventListener('click',e=>{if(skip){skip=false;e.stopPropagation();e.preventDefault()}},true);
  pick(at(),true);
});

// ---- Pictures never pop in ----------------------------------------------------------------------
// Once the first screen is up, the rest is fetched long before anyone scrolls to it. One that is still on its way fades in.
$$('img[loading=lazy]').forEach(i=>{
  if(i.complete&&i.naturalWidth)return;
  i.style.opacity=0;i.decoding='sync';
  const show=()=>{i.style.opacity='';if(!calm.matches)i.animate([{opacity:0},{opacity:1}],{duration:450,easing:'ease-out'})};
  i.addEventListener('load',show,{once:true});i.addEventListener('error',show,{once:true});
});
const rest=()=>$$('img[loading=lazy]').forEach(i=>i.loading='eager');
if(document.readyState==='complete')rest();else addEventListener('load',rest);

// ---- The drones' stats stand on the model view. They make way while someone uses the model ----
{const stage=document.querySelector('#s-drones'),box=stage.querySelector('.meters'),views=[...stage.querySelectorAll('.viewer')];let from=null,busy=false,timer=0;
const show=()=>box.classList.toggle('gone',busy||views.some(v=>!v.inert&&v.matches('.picked,.free')));
// After a turn they come back only if no part of the drone stands where they are.
const rest=ms=>{clearTimeout(timer);timer=setTimeout(()=>{const v=views.find(v=>!v.inert);if(viewers.get(v).view?.covers(box.getBoundingClientRect()))return;busy=false;show()},ms)};
const use=()=>{clearTimeout(timer);busy=true;show()};
stage.addEventListener('pointerdown',e=>{if(e.target.closest('.surface'))from=[e.clientX,e.clientY]});
addEventListener('pointermove',e=>{if(from&&!busy&&Math.hypot(e.clientX-from[0],e.clientY-from[1])>5)use();else if(from&&busy)clearTimeout(timer)});
for(const n of ['pointerup','pointercancel'])addEventListener(n,()=>{if(from&&busy)rest(2500);from=null});
stage.addEventListener('keydown',e=>{if(e.target.closest('.surface')&&/^Arrow/.test(e.key)){use();rest(2500)}});
// Another drone starts fresh.
new MutationObserver(list=>{if(list.some(m=>m.attributeName==='inert')){clearTimeout(timer);busy=false}if(busy&&!from&&!views.find(v=>!v.inert)?.matches('.turned'))busy=false;show()}).observe(stage,{subtree:true,attributes:true,attributeFilter:['class','inert']});}
// ---- Full screen ----------------------------------------------------------------------------------
// The stage grows out of its place on the page and goes back into it. The model never leaves the picture: its camera
// carries on from where it was. A tap in between turns the move round.
function Full(root,v){
  const stage=root.parentElement,page=v.page,button=$('.expand',root),view=v.view,EASE='cubic-bezier(.32,.72,0,1)';
  let on=false,job=null,hold=null,small=null;
  const parts=()=>$$('.panel,.explode,.shut,.hint,.expand',root),rects=()=>parts().map(e=>e.getBoundingClientRect());
  function lay(full){
    if(full&&!hold){hold=document.createElement('div');hold.style.height=stage.offsetHeight+'px';stage.before(hold)}
    if(!full&&hold){hold.remove();hold=null}
    stage.classList.toggle('full',full);page.classList.toggle('holding',full);
  }
  function say(){
    button.setAttribute('aria-pressed',on);button.setAttribute('aria-label',on?'Leave full screen':'Full screen');
    root.classList.toggle('free',on);
    // Everything around the stage rests, at every level up to the page.
    for(let me=stage;me!==page;me=me.parentElement)for(const e of me.parentElement.children)if(e!==me&&e!==hold)e.inert=on;
  }
  function move(from,moves,closing){
    const all=[],W=stage.offsetWidth,H=stage.offsetHeight,add=(el,frames,o={})=>{
      if(closing)frames=frames.slice().reverse().map(f=>f.offset===undefined?f:{...f,offset:1-f.offset});
      all.push(el.animate(frames,{duration:450,easing:EASE,fill:'both',...o}));
    };
    const light=document.createElement('div');light.className='ghost';light.style.cssText=`left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;stage.prepend(light);
    add(stage,[{clipPath:`inset(${Math.max(from.top,$('.bar',page).offsetHeight)}px ${W-from.right}px ${H-from.bottom}px ${from.left}px)`},{clipPath:'inset(0px 0px 0px 0px)'}]);
    add(light,[{transform:'none'},{transform:`translate(${-from.left}px,${-from.top}px) scale(${W/from.width},${H/from.height})`}]);
    add(light,[{opacity:1},{opacity:1,offset:.2},{opacity:0,offset:.8},{opacity:0}],{easing:'linear'});
    parts().forEach((e,i)=>add(e,[{translate:moves[i]},{translate:'0px 0px'}]));
    add($('.names',root),[{opacity:1},{opacity:0,offset:.15},{opacity:0,offset:.7},{opacity:1}],{easing:'linear'});
    const mine=job={all,finish(){
      if(job!==mine)return;
      job=null;light.remove();
      const was=stage.getBoundingClientRect();
      if(!on)lay(false);
      all.forEach(a=>a.cancel());
      if(!on){view.box(null);view.carry(was)}
    }};
    Promise.all(all.map(a=>a.finished)).then(()=>mine.finish(),()=>{});
  }
  const inside=()=>({x:small.left,y:small.top,w:small.width,h:small.height});
  const gaps=(a,b)=>a.map((r,i)=>(r.left-b[i].left)+'px '+(r.top-b[i].top)+'px');
  function set(next){
    if(next===on||film)return;
    on=next;
    if(job){job.all.forEach(a=>a.reverse());say();view.box(on?null:inside());return}
    if(on){
      small=stage.getBoundingClientRect();const a=rects();lay(true);say();const b=rects();
      if(!calm.matches)move(small,gaps(a,b),false);
      view.carry(small);
    }else{
      const b=rects(),was=stage.getBoundingClientRect();lay(false);small=stage.getBoundingClientRect();const a=rects();say();
      if(calm.matches){view.carry(was);return}
      lay(true);view.box(inside());move(small,gaps(a,b),true);
    }
  }
  button.addEventListener('click',()=>set(!on));
  return {get on(){return on},set,finish(){job?.finish()},
    // The page is gone: put everything back without a move.
    reset(){job?.finish();if(!on)return;on=false;lay(false);say();view.box(null)}};
}
// ---- Project pages --------------------------------------------------------------------------------
// A card opens into its page: the page is uncovered from the card outward while the product travels from its place on
// the card to its place on the stage. Going back is the same move the other way, and a tap in between turns it round.
const pages=new Map($$('.page').map(p=>[p.id,p])),home=[$('.nav'),$('main')],MOVE='cubic-bezier(.32,.72,0,1)';
const lock=on=>{
  const bar=innerWidth-document.documentElement.clientWidth;
  // Only a scrollbar needs this. Without one (phones) the page underneath is left alone, so it can't move.
  if(on&&!bar)return;
  if(on)document.documentElement.style.setProperty('--sb',bar+'px');
  document.documentElement.classList.toggle('locked',on);
  if(!on)document.documentElement.style.removeProperty('--sb');
};
// Where a picture is really drawn inside its box.
function drawn(i){
  const b=i.getBoundingClientRect(),k=Math.min(b.width/i.naturalWidth,b.height/i.naturalHeight),w=i.naturalWidth*k,h=i.naturalHeight*k;
  return {x:b.left+(b.width-w)/2,y:b.top+(b.height-h)/2,w,h};
}
const seen=(el,part=.35)=>{const r=el.getBoundingClientRect();return Math.min(r.bottom,innerHeight)-Math.max(r.top,0)>Math.min(r.height,innerHeight)*part};
const front=page=>[...viewers].find(([root,v])=>v.page===page&&!root.inert);
const homeTile=id=>$('#work .tile[href="#'+id+'"]');
function wake(){viewers.forEach((v,root)=>{draw(v,root);if(live(v,root)&&v.full)hello(v)})}
function away(page){page.classList.remove('on','top');page.inert=true;page.scrollTop=0;viewers.forEach(v=>{if(v.page===page){v.big?.reset();v.bubbles.reset();v.view?.home()}})}

// Room under the page for the part of the screen behind Safari's toolbar.
const FLOOR=140,LONG=560,GLIDE='cubic-bezier(.4,.12,.1,1)';
// Every frame of the opening, from the card (0) to the page (1). Returns the animations and the way to clear them.
function shoot(page,tile,closing,between,shot){
  const all=[],extra=[],time={duration:LONG,easing:GLIDE,fill:'both'},add=(el,frames,o={})=>{
    if(closing)frames=frames.slice().reverse().map(f=>f.offset===undefined?f:{...f,offset:1-f.offset});
    all.push(el.animate(frames,{...time,...o}));
  };
  const [root,v]=front(page),stage=$('.stage',page),words=$$('.builds,.nums>div,.brief,.gal,.app,.more-link,.next',page).filter(w=>!w.closest('.off'));
  if(!tile||!seen(tile,.12)){add(page,[{opacity:0},{opacity:1}],{duration:260,easing:'linear'});return {all,extra}}
  const c=tile.getBoundingClientRect(),W=page.offsetWidth,s=stage.getBoundingClientRect(),y=page.scrollTop,flat=innerWidth===document.documentElement.clientWidth&&!$('html.locked');
  const seenH=page.offsetHeight,H=seenH+(flat?FLOOR:0);
  if(flat){
    const pad=page.style.paddingBottom,floor=document.createElement('div');floor.className='floor';floor.style.cssText=`top:${y+seenH}px;height:${FLOOR}px`;
    page.classList.add('laid');Object.assign(page.style,{top:scrollY+'px',width:W+'px',height:H+'px',paddingBottom:FLOOR+'px'});page.append(floor);
    page.offsetHeight;page.scrollTop=y;// a page that changes its position forgets how far it was scrolled
    extra.push(floor,{remove(){const t=page.scrollTop;page.classList.remove('laid');Object.assign(page.style,{top:'',width:'',height:'',paddingBottom:pad});page.offsetHeight;page.scrollTop=t}});
  }
  // The page itself is see-through on the way. What is around the card sinks into the dark while its light grows, so there is
  // no black edge that wipes over the neighbors.
  page.classList.add('clear');extra.push({remove(){page.classList.remove('clear')}});
  const dusk=document.createElement('div');dusk.className='dusk';dusk.style.cssText=`top:${scrollY}px;height:${seenH+FLOOR}px`;document.body.append(dusk);extra.push(dusk);
  for(const d of [dusk,$('.floor',page)])if(d)add(d,[{opacity:0},{opacity:1,offset:.42},{opacity:1}],{easing:'linear'});
  // The real card is away meanwhile, or its button would show under the one that moves.
  tile.style.visibility='hidden';extra.push({remove(){tile.style.visibility=''}});
  // The menu stays above the card for as long as the card is there, as on the home page.
  if(!between){
    home[0].classList.add('over');extra.push({remove(){home[0].classList.remove('over')}});
    // The dark behind the menu stays until everything under it is dark, or the words there would show through.
    if(home[0].classList.contains('past')){
      const cap=document.createElement('div');cap.className='cap';cap.style.top=scrollY+'px';document.body.append(cap);extra.push(cap);
      add(cap,[{opacity:0},{opacity:1,offset:.12},{opacity:1,offset:.42},{opacity:0,offset:.43},{opacity:0}],{easing:'linear'});
    }
    add(home[0],[{opacity:1},{opacity:1,offset:.12},{opacity:0,offset:.4},{opacity:0}],{easing:'linear'});
  }
  // The card's light becomes the stage's light.
  const fly=document.createElement('div');fly.className='fly';fly.dataset.p=page.dataset.p;fly.setAttribute('aria-hidden','true');fly.style.cssText=`top:${y}px;width:${W}px;height:${H}px`;
  const under=fly.cloneNode();under.classList.add('under');extra.push(fly,under);
  const light=document.createElement('div');light.className='fly-light';light.style.cssText=`left:${c.left}px;top:${c.top}px;width:${c.width}px;height:${c.height}px`;
  light.style.setProperty('--at',getComputedStyle(tile).getPropertyValue('--at'));
  page.append(under,fly);
  // Far down the page there is no stage to come from: the card rises out of the dark in its own place.
  const near=s.bottom>40&&s.top<seenH,FAR=`translate(${c.width*.05}px,${70+c.height*.05}px) scale(.9)`;
  if(shot&&!near){shot.stop();shot=null}
  // The menu leaves before the bar of the page comes, so no words ever cross. Far down, the bar covers words until they are gone.
  const bar=$('.bar',page),edge=bar.getBoundingClientRect().bottom;
  add(bar,[{opacity:0},{opacity:0,offset:.42},{opacity:1,offset:y>4?.6:.85},{opacity:1}],{easing:'linear'});
  // Underneath is the light of the stage itself, solid the whole way, so the card's light melts into it without a darker band.
  if(near){
    const glow=document.createElement('div');glow.className='ghost';glow.style.cssText=light.style.cssText;glow.style.setProperty('--at',getComputedStyle(stage).getPropertyValue('--at'));under.append(glow);
    add(glow,[{transform:'none'},{transform:`translate(${s.left-c.left}px,${s.top-c.top}px) scale(${s.width/c.width},${s.height/c.height})`}]);
    stage.classList.add('bare');extra.push({remove(){stage.classList.remove('bare')}});
  }
  under.append(light);
  add(light,[{transform:'none'},{transform:near?`translate(${s.left-c.left}px,${s.top-c.top}px) scale(${s.width/c.width},${s.height/c.height})`:FAR}]);
  // The stage shows only where that light already is, so no brighter strip runs ahead of it.
  const o=v=>Math.max(0,v)+'px';
  if(near)add(stage,[{clipPath:`inset(${o(c.top-s.top)} ${o(s.right-c.right)} ${o(s.bottom-c.bottom)} ${o(c.left-s.left)})`},{clipPath:'inset(0px 0px 0px 0px)'}]);
  add(light,near?[{opacity:1},{opacity:1,offset:.25},{opacity:0,offset:.8},{opacity:0}]:[{opacity:1},{opacity:0,offset:.64},{opacity:0}],{easing:'linear'});
  // The words of the card leave first, the words of the page come last.
  const text=tile.cloneNode(true);text.removeAttribute('href');$('.th',text).style.visibility='hidden';text.className+=' fly-words';text.style.cssText=light.style.cssText;fly.append(text);
  add(text,[{opacity:1},{opacity:0,offset:.3},{opacity:0}],{easing:'linear'});
  // The page's own words rise into place one after the other, from the top down.
  for(const w of words){
    const r=w.getBoundingClientRect(),late=!near?.56:r.left>=s.right-2?.7:.34+.16*clamp(r.top/seenH,0,1);// words beside the stage wait until the light has left their place
    add(w,[{opacity:0},{opacity:0,offset:late},{opacity:1,offset:late+(near&&late<.6?.42:Math.min(.34,1-late))},{opacity:1}],{easing:'linear'});
    if(r.top<seenH&&r.top>=edge&&!w.matches('.builds'))add(w,[{translate:'0px 34px'},{translate:'0px 0px'}]);
  }
  // The product travels.
  const from=$('.th',tile),model=!!v.view,to=model?$('.poster',root):$('.slide>img',root),still=v.bubbles.on<0||model&&!root.classList.contains('ready');
  // The numbers on the stage are away while the product flies past them.
  const stats=$('.meters',page);if(stats)add(stats,[{opacity:0},{opacity:0,offset:.74},{opacity:1}],{easing:'linear'});
  const hide=$$('.panel,.explode,.shut,.hint,.expand,.topic,.tools',root);
  for(const w of hide){const o=getComputedStyle(w).opacity;add(w,[{opacity:0},{opacity:0,offset:.42},{opacity:o,offset:.86},{opacity:o}],{easing:'linear'})}
  if(near&&from.naturalWidth&&to.naturalWidth){
    const a=drawn(from),b=drawn(to),same=from.currentSrc===to.currentSrc;
    const go=(src,own,other,fade)=>{
      const i=new Image();i.src=src;i.alt='';i.decoding='sync';i.className='fly-pic';i.style.cssText=`left:${own.x}px;top:${own.y}px;width:${own.w}px;height:${own.h}px`;under.append(i);// behind the buttons and names, like the real one
      const k=other.w/own.w,t=`translate(${other.x+other.w/2-own.x-own.w/2}px,${other.y+other.h/2-own.y-own.h/2}px) scale(${k})`;
      add(i,own===a?[{transform:'none'},{transform:t}]:[{transform:t},{transform:'none'}]);
      if(fade)add(i,own===a?[{opacity:1},{opacity:1,offset:.45},{opacity:0,offset:.95},{opacity:0}]:[{opacity:0},{opacity:1,offset:.7},{opacity:1}],{easing:'linear'});
    };
    // The picture keeps the larger of its two sizes, so it is never blown up.
    if(same&&(still||shot))b.w>=a.w?go(to.currentSrc,b,a):go(from.currentSrc,a,b);
    else{go(from.currentSrc,a,b,true);if(still)go(to.currentSrc,b,a,true)}
    // A model that was turned or taken apart flies along and turns back on the way.
    if(shot){
      const q=$('canvas',root).getBoundingClientRect(),k=a.w/b.w,X=a.x+a.w/2-(b.x+b.w/2-q.left)*k-q.left,Y=a.y+a.h/2-(b.y+b.h/2-q.top)*k-q.top;
      const pic=shot.canvas,own=under.lastChild;
      pic.className='fly-pic';pic.style.cssText=`left:${q.left}px;top:${q.top}px;width:${q.width}px;height:${q.height}px;transform-origin:0 0`;under.append(pic);
      add(pic,[{transform:`translate(${X}px,${Y}px) scale(${k})`},{transform:'none'}]);
      shot.run(all.at(-1),LONG*.7);extra.push({remove(){pic.remove();shot.stop()}});
      // By then both look the same, so the change can't be seen.
      add(pic,[{opacity:0},{opacity:0,offset:.2},{opacity:1,offset:.26},{opacity:1}],{easing:'linear'});
      add(own,[{opacity:1},{opacity:1,offset:.26},{opacity:0,offset:.28},{opacity:0}],{easing:'linear'});
    }
    // The flying picture replaces the real one at once. A model that was turned or taken apart gives way to it quickly.
    const real=model?[$('canvas',root),$('.names',root),to]:[$('.belt',root)],moved=!still||v.bubbles.apart||root.classList.contains('turned');
    for(const e of real){const o=closing&&moved&&e!==to&&!(shot&&e===real[0])?getComputedStyle(e).opacity:0;add(e,[{opacity:0},{opacity:0,offset:model&&e===real[1]?.8:.5},{opacity:o}],{easing:'linear'})}
  }else if(from.naturalWidth){
    // Scrolled past the stage there is nothing to travel, so the product appears in its place on the card.
    const a=drawn(from),i=new Image();i.src=from.currentSrc;i.alt='';i.className='fly-pic';i.style.cssText=`left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px`;fly.append(i);
    add(i,[{opacity:1},{opacity:1,offset:.3},{opacity:0,offset:.64},{opacity:0}],{easing:'linear'});
    add(i,[{transform:'none'},{transform:`translate(${(c.left+c.width/2-a.x-a.w/2)*.1}px,${70+(c.top+c.height/2-a.y-a.h/2)*.1}px) scale(.9)`}]);
  }
  return {all,extra};
}
// One move at a time. A second wish during a move turns it round if it is the same page, otherwise the move is finished first.
function run(page,tile,closing,done,between=false,shot=null){
  const {all,extra}=shoot(page,tile,closing,between,shot);
  const job=film={page,closing,between,back:false,all,finish(){
    if(film!==job)return;film=null;all.forEach(a=>a.cancel());extra.forEach(e=>e.remove());done(job.back);
  }};
  Promise.all(all.map(a=>a.finished)).then(()=>job.finish(),()=>{});
  // The first picture is drawn and standing before the clock starts. Otherwise a phone skips the beginning and the move jumps.
  all.forEach(a=>a.pause());
  job.go=()=>{if(job.on||film!==job)return;job.on=true;all.forEach(a=>a.play())};
  requestAnimationFrame(()=>requestAnimationFrame(job.go));setTimeout(job.go,120);
}
function open(id,tile=null,cut=false){
  if(film){if(film.page.id===id)return turn(true);film.finish()}
  if(current?.id===id)return;
  const page=pages.get(id),old=current;current=page;
  viewers.forEach((v,root)=>{v.view?.show(false);if(v.page===page&&v.view&&!root.inert)pull(root.dataset.model).catch(()=>{})});
  if(!old){stopGlide();lock(true);home.forEach(e=>e.inert=true)}else old.inert=true;
  page.scrollTop=0;page.inert=false;page.classList.add('on','top');
  $$('.belt img',page).forEach(i=>i.loading='eager');
  const land=back=>{
    if(back){current=old;away(page);if(old)old.inert=false;else{free();tile?.focus({preventScroll:true})}wake();return}
    page.classList.remove('top');if(old)away(old);$('.back',page).focus({preventScroll:true});wake();
  };
  if(cut||calm.matches)return land(false);
  run(page,tile,false,land,!!old);
}
function free(){home.forEach(e=>e.inert=false);lock(false);where();tidy()}
// The address is put right only once the page is gone, and the browser may not scroll the home page while it does that.
let keep=null;
function tidy(){
  if(!wanted())return;
  try{if(depth){keep=scrollY;history.back()}else history.replaceState(null,'',location.pathname+location.search)}catch{}
  depth=0;
}
function close(cut=false){
  // On the way in from the home page: turn round. On the way from project to project: arrive first, then go home.
  if(film){if(film.closing||!film.between)return turn(false);film.finish()}
  const page=current;if(!page)return;
  const tile=homeTile(page.id);
  viewers.forEach(v=>v.big?.finish());
  // Come back to the card this project belongs to, also after going from project to project.
  // Its product must be in full view, or it would fly off the screen.
  const r=tile.getBoundingClientRect(),h=drawn($('.th',tile)),top=innerWidth<760?80:88,low=innerHeight-24;
  if(h.y<top||h.y+h.h>low){
    const by=r.height<=low-top?(h.y<top?r.top-top:r.bottom-low):h.y<top?h.y-top-8:h.y+h.h-low;
    scrollTo({top:Math.max(0,scrollY+by),behavior:'instant'});
  }
  // Far down the page there is no product to fly back, so the page itself shrinks to the card.
  const shot=calm.matches||cut?null:front(page)[1].view?.flight();
  viewers.forEach(v=>v.view?.show(false));page.classList.add('top');
  const land=back=>{
    if(back){page.classList.remove('top');wake();return}
    current=null;away(page);free();tile.focus({preventScroll:true});
  };
  if(cut||calm.matches)return land(false);
  run(page,tile,true,land,false,shot);
}
// toOpen: the way the move should end.
function turn(toOpen){
  const ends=film.closing===film.back;// true: the page ends open
  if(ends===toOpen)return;
  if(!film.on){film.go();film.all.forEach(a=>a.currentTime=1)}
  film.back=!film.back;film.all.forEach(a=>a.reverse());
}
// The browser's own Back button leaves a project too.
try{history.scrollRestoration='manual'}catch{}
// The focus ring is for people using keys. After a tap, Safari would also draw it on whatever the page focuses itself.
addEventListener('keydown',()=>document.documentElement.classList.add('keys'),true);
addEventListener('pointerdown',()=>document.documentElement.classList.remove('keys'),true);
let depth=0;
const wanted=()=>{const id=location.hash.slice(1);return pages.has(id)?id:null};
function visit(id,from){
  const tile=from.classList.contains('tile')?from:homeTile(id);
  try{if(current)history.replaceState({p:id},'','#'+id);else{history.pushState({p:id},'','#'+id);depth=1}}catch{}
  open(id,tile);
}
function leave(){close()}
addEventListener('popstate',e=>{
  const id=wanted();
  if(keep!==null){
    const y=keep;keep=null;const hold=()=>{if(!current&&Math.abs(scrollY-y)>1)scrollTo({top:y,behavior:'instant'})};hold();requestAnimationFrame(hold);
    if(current){try{history.pushState({p:current.id},'','#'+current.id);depth=1}catch{}}
    return;
  }
  if(id){depth=1;open(id,homeTile(id),e.hasUAVisualTransition)}else{depth=0;close(e.hasUAVisualTransition)}});
$$('.back').forEach(b=>b.addEventListener('click',leave));
addEventListener('keydown',e=>{if(e.key==='Escape'&&current&&!$('#photo').open){const big=front(current)[1].big;big?.on?big.set(false):leave()}});

viewers.forEach((v,root)=>{if(v.view)v.big=Full(root,v)});
// ---- Links inside the page: one glide from here to there, slow at both ends ------------------------
function settle(id,cut=false){
  const el=document.getElementById(id);if(!el)return;
  const end=()=>id==='top'?0:Math.min(document.documentElement.scrollHeight-innerHeight,el.getBoundingClientRect().top+scrollY-(innerWidth<760?66:76));
  stopGlide();
  const from=scrollY,far=Math.abs(end()-from);
  if(cut||calm.matches||far<4)return scrollTo({top:end(),behavior:'instant'});
  // A longer way takes a little longer, never more than 1.4 s.
  const time=clamp(560+far*.13,600,1400),t0=performance.now();
  const tick=now=>{
    const t=clamp((now-t0)/time,0,1),k=t<.5?8*t**4:1-(-2*t+2)**4/2;
    scrollTo({top:from+(end()-from)*k,behavior:'instant'});
    if(t<1)glide=requestAnimationFrame(tick);else stopGlide();
  };
  glide=requestAnimationFrame(tick);
}
// The menu keeps its name until the glide ends.
function stopGlide(){cancelAnimationFrame(glide);if(!glide)return;glide=0;where()}
for(const n of ['wheel','touchstart'])addEventListener(n,stopGlide,{passive:true});
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');if(!a)return;
  e.preventDefault();menu(false);const id=a.hash.slice(1);
  if(pages.has(id))return visit(id,a);
  settle(id);try{history.replaceState(null,'',a.hash)}catch{}
});

// ---- Menu: names where you are ------------------------------------------------------------------
const here=$('#here'),list=$('#menu');
function menu(open){here.setAttribute('aria-expanded',open);list.classList.toggle('open',open);list.inert=!open}
here.addEventListener('click',()=>menu(here.getAttribute('aria-expanded')!=='true'));
addEventListener('keydown',e=>{if(e.key==='Escape'&&list.classList.contains('open')){menu(false);here.focus()}});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.nav'))menu(false)});
const places=$$('[data-here]');let was='';
function where(){
  const y=innerHeight*.4;let now='Work';
  for(const p of places)if(p.getBoundingClientRect().top<y)now=p.dataset.here;
  if(scrollY+innerHeight>document.documentElement.scrollHeight-4)now=places.at(-1).dataset.here;
  if(now!==was&&!glide){was=now;const b=$('b',here);b.textContent=now;if(!calm.matches)b.animate([{opacity:0},{opacity:1}],{duration:200,easing:'linear'})}
  $('.nav').classList.toggle('past',scrollY>24);
}
addEventListener('scroll',where,{passive:true});addEventListener('resize',where);where();

// ---- Jobs ----------------------------------------------------------------------------------------
// The text stands still and is uncovered from the top. A tap in the middle of a move turns it round.
$$('.job button').forEach(b=>b.addEventListener('click',()=>{
  const job=b.closest('.job'),more=$('.more',job),on=b.getAttribute('aria-expanded')!=='true',now=more.offsetHeight;
  b.setAttribute('aria-expanded',on);more.inert=!on;
  more.style.height=now+'px';more.offsetHeight;job.classList.toggle('open',on);
  more.style.height=(on?more.scrollHeight:0)+'px';
  if(calm.matches)more.style.height='';
}));
$$('.more').forEach(m=>m.addEventListener('transitionend',e=>{if(e.target===m&&e.propertyName==='height')m.style.height=''}));

// ---- Photos: the one you tap grows, and goes back to its place -------------------------------------
const box=$('#photo'),big=$('img',box);let source=null;
const gap=()=>{const a=source.getBoundingClientRect(),b=big.getBoundingClientRect(),k=Math.min(a.width/b.width,a.height/b.height);return 'translate('+(a.left+a.width/2-b.left-b.width/2)+'px,'+(a.top+a.height/2-b.top-b.height/2)+'px) scale('+k+')'};
const EASE='cubic-bezier(.32,.72,0,1)';
$$('.rail button').forEach(b=>b.addEventListener('click',async()=>{
  source=$('img',b);big.src=b.dataset.full||source.src;big.alt=source.alt;$('p',box).textContent=b.nextElementSibling.textContent;
  await big.decode().catch(()=>{});
  box.showModal();
  if(!calm.matches){big.animate([{transform:gap()},{transform:'none'}],{duration:450,easing:EASE});box.animate([{backgroundColor:'#0b0a1000'},{backgroundColor:'#0b0a10'}],{duration:300})}
}));
box.addEventListener('click',async()=>{
  if(!calm.matches){box.animate([{backgroundColor:'#0b0a10'},{backgroundColor:'#0b0a1000'}],{duration:340,fill:'forwards'}).id='out';await big.animate([{transform:'none'},{transform:gap()}],{duration:360,easing:EASE}).finished.catch(()=>{})}
  box.close();box.getAnimations().forEach(a=>a.cancel());
});
// Links people may have saved from the earlier site.
const OLD={'syringe-pumps':'pumps','assembly-fixture':'fixture','smart-planter':'planter','five-inch':'drones',skyhopper:'drones',falcon:'drones','other-projects':'other'}[location.hash.slice(1)];
if(OLD)try{history.replaceState(null,'','#'+OLD)}catch{}
if(location.hash.length>1)requestAnimationFrame(()=>{const id=location.hash.slice(1);pages.has(id)?open(id,null,true):settle(id,true)});
}
