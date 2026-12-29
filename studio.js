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
// The unseen pump lies exactly over the one on stage.
const align=()=>{const top=panels[picked()].offsetTop;panels.forEach((p,i)=>p.style.top=i===picked()?'':top+'px')};
const line=Motion.belt({
  nodes:img=>[img],wide:()=>pictures[picked()].parentElement.clientWidth,
  next:(img,way)=>pictures[pictures.indexOf(img)+way],
  show:(img,on)=>{img.classList.toggle('passing',on);if(on)align()},
});
line.set(pictures[picked()]);
item.glide=(from,to,way)=>{
  if(line.picked!==from)line.set(from);
  align();line.go(to,way);
};
item.addEventListener('dragstart',e=>e.preventDefault());
for(const picture of pictures)Motion.swipe(picture.parentElement,line,{pick:img=>tabs[pictures.indexOf(img)].click()});
})();

// A picture that wasn't there when the page was drawn fades in when it arrives, instead of popping in.
(()=>{
'use strict';
for(const img of document.querySelectorAll('.im img,.me img,.builds img,.how img,.app-still,.ib .th')){
  if(img.complete&&img.naturalWidth||img.onload)continue;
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
