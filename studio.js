// The drones card: pick a build and its picture slides in, and the project opens on that build.
(()=>{
'use strict';
const picker=document.querySelector('.it>.picker');
if(!picker)return;
const buttons=[...picker.querySelectorAll('button')],tabs=buttons.map(b=>document.getElementById(b.dataset.tab));
const pictures=buttons.map(b=>{const load=src=>{const i=new Image();i.src=src;return i};return [load('img/lit_'+b.dataset.build+'.webp'),load('img/lit_'+b.dataset.build+'_fly.webp')]});
const cards=()=>document.querySelectorAll('.ib[data-p=drones] .th');
let picked=buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true'),flight=null;
picker.style.setProperty('--at',picked);
function show(index){
  picked=index;
  picker.style.setProperty('--at',index);
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
  for(const th of cards()){th.src=pictures[index][0].src;th.dataset.fly=pictures[index][1].src}
}
function pick(index){
  if(index===picked)return;
  flight?.end();
  const th=picker.parentElement.querySelector('.ib .th'),way=Math.sign(index-picked),wide=picker.parentElement.clientWidth;
  const old=th.cloneNode();old.classList.add('ghost');
  show(index);
  tabs[index].click();
  if(Motion.still.matches)return;
  th.after(old);
  const o={duration:440,easing:Motion.SLIDE,fill:'both'},x=v=>'translateX('+v*wide+'px)';
  const list=[old.animate([{transform:x(0)},{transform:x(-way)}],o),th.animate([{transform:x(way)},{transform:x(0)}],o)];
  const mine=flight={end(){list.forEach(a=>a.cancel());old.remove();if(flight===mine)flight=null}};
  list[1].finished.then(()=>mine.end(),()=>{});
}
buttons.forEach((b,i)=>b.addEventListener('click',()=>pick(i)));
// A build picked on the opened page is the one the card shows when it closes.
const watch=new MutationObserver(()=>{
  const index=tabs.findIndex(t=>t.getAttribute('aria-selected')==='true');
  if(index>=0&&index!==picked)show(index);
});
tabs.forEach(t=>watch.observe(t,{attributes:true,attributeFilter:['aria-selected']}));
// Opening the card in the middle of a slide lands it first.
picker.parentElement.querySelector('.ib').addEventListener('click',()=>flight?.end(),{capture:true});
})();
