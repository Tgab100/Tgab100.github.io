// The drones card: tap a build or swipe sideways, its picture slides in, and the project opens on that build.
(()=>{
'use strict';
const picker=document.querySelector('.it>.picker');
if(!picker)return;
const item=picker.parentElement,buttons=[...picker.querySelectorAll('button')],tabs=buttons.map(b=>document.getElementById(b.dataset.tab));
const files=buttons.map(b=>['img/lit_'+b.dataset.build+'.webp','img/lit_'+b.dataset.build+'_fly.webp']);
let picked=buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true'),flight=null,drag=null;

// One loaded picture per build stands by. It moves into the card itself, because Safari shows a new or changed picture empty at first.
const spares=[];
function spare(i){
  if(!spares[i]){
    const img=spares[i]=new Image();
    img.className='th';img.alt='';img.draggable=false;img.dataset.fly=files[i][1];img.src=files[i][0];
    // The travelling picture is made ready too, so opening or closing on any build never starts empty.
    const ready=()=>Directions.prepare(img);
    img.complete&&img.naturalWidth?ready():img.addEventListener('load',ready,{once:true});
  }
  return spares[i];
}
// Loaded once the page itself is done, or when the card comes near.
const prepare=()=>{near.disconnect();files.forEach((f,i)=>spare(i))};
const near=new IntersectionObserver(([e])=>{if(e.isIntersecting)prepare()},{rootMargin:'1500px'});
near.observe(item);
document.readyState==='complete'?prepare():addEventListener('load',prepare,{once:true});

function mark(index){
  picked=index;
  // While the project is open the list holds a copy of the picker, and the closing card is made from that copy.
  for(const p of document.querySelectorAll('.picker')){
    p.style.setProperty('--at',index);
    p.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
  }
}
// The copies made while a project is open need the pink bar's place written out from the start.
mark(picked);
const picture=()=>item.querySelector(':scope>.ih .ib .th');
const shift=(el,x)=>el.style.transform=x?'translateX('+x+'px)':'';
// Slides from the picked build to another one. x: how far a finger has already pulled the picture.
function slide(index,x=0){
  flight?.end();
  const old=picture(),was=picked,way=Math.sign(index-was),wide=item.clientWidth,next=spare(index);
  mark(index);
  tabs[index].click();
  const land=()=>{
    if(flight===mine)flight=null;
    list.forEach(a=>a.cancel());
    shift(old,0);shift(next,0);next.classList.remove('ghost');
    if(!next.isConnected)old.after(next);
    old.remove();spares[was]=old;spares[index]=null;
  };
  const mine=flight={end:land};
  let list=[];
  if(Motion.still.matches){land();return}
  next.classList.add('ghost');old.after(next);
  const o={duration:440*Math.max(.55,1-Math.abs(x)/wide),easing:Motion.SLIDE,fill:'both'},at=v=>({transform:'translateX('+v+'px)'});
  list=[old.animate([at(x),at(-way*wide)],o),next.animate([at(x+way*wide),at(0)],o)];
  list[1].finished.then(()=>{if(flight===mine)land()},()=>{});
}
buttons.forEach((b,i)=>b.addEventListener('click',()=>{if(i!==picked)slide(i)}));

// A finger or mouse pulls the picture sideways, with the next build beside it and the pink bar in step.
let swiped=false;
item.addEventListener('pointerdown',e=>{
  swiped=false;
  // The screen's own edge belongs to the phone's Back swipe.
  if(!e.isPrimary||e.button!==0||item.classList.contains('sheet')||e.pointerType==='touch'&&e.clientX<24)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,on:false,by:0,trail:[]};
});
item.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y,wide=item.clientWidth;
  if(!drag.on){
    if(Math.abs(dx)<8||Math.abs(dx)<=Math.abs(dy))return;
    flight?.end();
    drag.on=swiped=true;drag.x+=Math.sign(dx)*8;drag.old=picture();
    item.setPointerCapture(e.pointerId);picker.classList.add('pulled');
  }
  const by=e.clientX-drag.x,way=by<0?1:-1,index=picked+way,next=files[index]&&spare(index);
  drag.trail=drag.trail.filter(p=>e.timeStamp-p.t<90);drag.trail.push({t:e.timeStamp,x:e.clientX});
  // It gives a little at the first and last build.
  drag.by=next?by:by*.25;
  if(drag.next!==next){drag.next?.remove();drag.next=next;if(next){next.classList.add('ghost');drag.old.after(next)}}
  shift(drag.old,drag.by);if(next)shift(next,drag.by+way*wide);
  picker.style.setProperty('--at',picked-drag.by/wide);
});
function drop(e){
  // A touch starts out held by the part under the finger, and letting go of that is not the end of the swipe.
  if(drag?.id!==e.pointerId||e.type==='lostpointercapture'&&e.target!==item)return;
  const {on,by,trail,next,old}=drag;drag=null;
  if(!on)return;
  picker.classList.remove('pulled');
  const wide=item.clientWidth,way=by<0?1:-1,first=trail[0],last=trail.at(-1);
  const speed=trail.length>1&&e.timeStamp-last.t<90?(last.x-first.x)/Math.max(8,last.t-first.t):0;
  if(e.type==='pointerup'&&next&&(Math.abs(by)>wide*.3||speed*-way>.3)){slide(picked+way,by);return}
  // Not far enough: everything glides back.
  picker.style.setProperty('--at',picked);
  const o={duration:Motion.still.matches?1:320,easing:Motion.SLIDE,fill:'both'},at=v=>({transform:'translateX('+v+'px)'});
  const list=[old.animate([at(by),at(0)],o)];
  if(next)list.push(next.animate([at(by+way*wide),at(way*wide)],o));
  const mine=flight={end(){if(flight===mine)flight=null;list.forEach(a=>a.cancel());shift(old,0);if(next){next.remove();next.classList.remove('ghost');shift(next,0)}}};
  list[0].finished.then(()=>{if(flight===mine)mine.end()},()=>{});
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])item.addEventListener(type,drop);
item.addEventListener('dragstart',e=>{if(!item.classList.contains('sheet'))e.preventDefault()});
// The end of a swipe is not a tap. A real tap lands a slide that is still on its way first.
item.addEventListener('click',e=>{
  if(swiped&&e.isTrusted){swiped=false;e.preventDefault();e.stopPropagation();return}
  if(e.target.closest('.ib'))flight?.end();
},{capture:true});

// A build picked on the opened page is the one the card shows when it closes.
const watch=new MutationObserver(()=>{
  const index=tabs.findIndex(t=>t.getAttribute('aria-selected')==='true');
  if(index<0||index===picked)return;
  spares[picked]=null;mark(index);
  for(const th of document.querySelectorAll('.ib[data-p=drones] .th')){th.dataset.fly=files[index][1];th.src=files[index][0]}
});
tabs.forEach(t=>watch.observe(t,{attributes:true,attributeFilter:['aria-selected']}));

// The row of builds on the opened page takes the same swipe. Turning the 3D model keeps its own finger movement.
const row=document.querySelector('.builds');let pull=null;
row.addEventListener('pointerdown',e=>{pull=e.isPrimary&&e.button===0&&!(e.pointerType==='touch'&&e.clientX<24)?{x:e.clientX,y:e.clientY}:null});
row.addEventListener('pointerup',e=>{
  if(!pull)return;
  const dx=e.clientX-pull.x,dy=e.clientY-pull.y;pull=null;
  if(Math.abs(dx)<36||Math.abs(dx)<2*Math.abs(dy))return;
  const tab=tabs[picked+(dx<0?1:-1)];
  // The browser may still send a tap to the build under the finger, so that one is swallowed.
  const eat=c=>{c.preventDefault();c.stopImmediatePropagation()};
  row.addEventListener('click',eat,{capture:true});
  setTimeout(()=>{row.removeEventListener('click',eat,{capture:true});tab?.click()});
});
row.addEventListener('pointercancel',()=>pull=null);
row.addEventListener('dragstart',e=>e.preventDefault());
})();
