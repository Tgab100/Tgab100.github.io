// The home page shows one build of each project. Its card opens on that build, whichever was looked at last.
window.homeBuild={drones:'falcon','syringe-pumps':'lever'};

(()=>{
'use strict';
const row=document.querySelector('.builds'),tabs=[...row.querySelectorAll('[role=tab]')];
// The pictures that stand in for the 3D models are fetched ahead, so switching drones never shows an empty stage.
const prepare=()=>document.querySelectorAll('.orbit[data-pose]').forEach(o=>o.standIn?.());
document.readyState==='complete'?prepare():addEventListener('load',prepare,{once:true});

// The row of builds on the opened page takes the same swipe. Turning the 3D model keeps its own finger movement.
let pull=null;
row.addEventListener('pointerdown',e=>{pull=e.isPrimary&&e.button===0&&!(e.pointerType==='touch'&&e.clientX<24)?{x:e.clientX,y:e.clientY}:null});
row.addEventListener('pointerup',e=>{
  if(!pull)return;
  const dx=e.clientX-pull.x,dy=e.clientY-pull.y;pull=null;
  if(Math.abs(dx)<36||Math.abs(dx)<2*Math.abs(dy))return;
  const tab=tabs[tabs.findIndex(t=>t.getAttribute('aria-selected')==='true')+(dx<0?1:-1)];
  // The browser may still send a tap to the build under the finger, so that one is swallowed.
  const eat=c=>{c.preventDefault();c.stopImmediatePropagation()};
  row.addEventListener('click',eat,{capture:true});
  setTimeout(()=>{row.removeEventListener('click',eat,{capture:true});tab?.click()});
});
row.addEventListener('pointercancel',()=>pull=null);
row.addEventListener('dragstart',e=>e.preventDefault());
})();

// The two pumps: a finger or mouse pulls the picture sideways with the other pump beside it. Tapping a name slides the same way.
(()=>{
'use strict';
const item=document.getElementById('syringe-pumps'),tabs=[...item.querySelectorAll('.choices [role=tab]')];
const panels=tabs.map(t=>document.getElementById(t.getAttribute('aria-controls'))),pictures=panels.map(p=>p.querySelector('.product .view img'));
const picked=()=>tabs.findIndex(t=>t.getAttribute('aria-selected')==='true');
const shift=(el,x)=>el.style.transform=x?'translateX('+x+'px)':'';
// The unseen pump lies exactly over the one on stage.
const align=()=>{const top=panels[picked()].offsetTop;panels.forEach((p,i)=>p.style.top=i===picked()?'':top+'px')};
let run=0,at=0,drag=null;
function rest(){run++;for(const p of pictures){p.getAnimations().forEach(a=>a.cancel());p.classList.remove('passing');shift(p,0)}}
item.glide=(from,to,way)=>{
  const share=at;rest();align();const mine=run;
  from.classList.add('passing');
  Motion.slide(from,to,way,share).then(()=>{if(mine===run)rest()});
};
item.addEventListener('dragstart',e=>e.preventDefault());
for(const stage of pictures.map(p=>p.parentElement)){
  stage.addEventListener('pointerdown',e=>{
    // The screen's own edge belongs to the phone's Back swipe.
    if(!e.isPrimary||e.button!==0||e.pointerType==='touch'&&e.clientX<24)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,on:false,by:0,trail:[]};
  });
  stage.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId||Motion.still.matches)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y,wide=stage.clientWidth,i=picked();
    if(!drag.on){
      if(Math.abs(dx)<8||Math.abs(dx)<=Math.abs(dy))return;
      drag.on=true;drag.x+=Math.sign(dx)*8;stage.setPointerCapture(e.pointerId);
      rest();align();
    }
    const by=e.clientX-drag.x,way=by<0?1:-1,next=pictures[i+way];
    drag.trail=drag.trail.filter(p=>e.timeStamp-p.t<90);drag.trail.push({t:e.timeStamp,x:e.clientX});
    // It gives a little at the first and last pump.
    drag.by=next?by:by*.25;
    pictures.forEach((p,k)=>{p.classList.toggle('passing',p===next);shift(p,k===i?drag.by:p===next?drag.by+way*wide:0)});
  });
  const drop=e=>{
    // A touch starts out held by the picture under the finger, and letting go of that is not the end of the swipe.
    if(drag?.id!==e.pointerId||e.type==='lostpointercapture'&&e.target!==stage)return;
    const {on,by,trail}=drag;drag=null;
    if(!on)return;
    const wide=stage.clientWidth,way=by<0?1:-1,i=picked(),next=pictures[i+way],first=trail[0],last=trail.at(-1);
    const speed=trail.length>1&&e.timeStamp-last.t<90?(last.x-first.x)/Math.max(8,last.t-first.t):0;
    if(e.type==='pointerup'&&next&&(Math.abs(by)>wide*.3||speed*-way>.3)){at=by/wide;tabs[i+way].click();at=0;return}
    // Not far enough: everything glides back.
    const mine=++run,o={duration:320,easing:Motion.SLIDE,fill:'both'},x=v=>({transform:'translateX('+v+'px)'});
    const list=[pictures[i].animate([x(by),x(0)],o)];
    if(next)list.push(next.animate([x(by+way*wide),x(way*wide)],o));
    list[0].finished.then(()=>{if(mine===run)rest()},()=>{});
  };
  for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,drop);
}
})();

// A picture that wasn't there when the page was drawn fades in when it arrives, instead of popping in.
(()=>{
'use strict';
for(const img of document.querySelectorAll('.im img,.me img,.builds img,.how img,.app-still,.ib .th')){
  if(img.complete&&img.naturalWidth)continue;
  // The card's picture is copied when its project opens, so it carries no class.
  const card=img.matches('.th');
  if(!card)img.classList.add('late');
  img.addEventListener('load',()=>{
    img.classList.remove('late');
    if(!Motion.still.matches&&img.offsetWidth)img.animate([{opacity:0},{opacity:1}],{duration:300,easing:'linear'});
  },{once:true});
  img.addEventListener('error',()=>img.classList.remove('late'),{once:true});
}
// Pictures further down are fetched ahead of the reader: the page's own once it has loaded, a project's when it opens.
const ahead=box=>box.querySelectorAll('img[loading=lazy]').forEach(i=>i.loading='eager');
const later=()=>document.querySelectorAll('.others,#about').forEach(ahead);
document.readyState==='complete'?later():addEventListener('load',later,{once:true});
document.querySelectorAll('.it').forEach(item=>item.querySelector('.ib').addEventListener('click',()=>setTimeout(()=>ahead(item),900)));
})();
