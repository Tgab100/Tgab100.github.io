// Experience entries open in place, and every tap turns the move round from exactly where it is.
//   Rows.toggle(details)
// While anything moves, every row that takes part is laid out open, and what lies below is moved up over the
// part that isn't uncovered yet. Only transforms change from frame to frame, so text is never laid out again.
// Each row has one position and one speed, pulled by the same spring. A tap only changes where it is going,
// so there is nothing to restart or queue, and several rows can move at once.
window.Rows=(()=>{
'use strict';
const root=document.documentElement,still=matchMedia('(prefers-reduced-motion: reduce)');
const PULL=15;                 // per second: the same settling time for short and long entries
const moving=new Map();        // details -> {li,cover,tall,at,speed,to,shift}
let blocks=[],frame=0,then=0,room=0,shown='';
const top=el=>el.getBoundingClientRect().top+scrollY;
const below=()=>[...document.querySelectorAll('.others,.about>*,.cols>div>*,.xp>li.xd,#contact')].filter(el=>!el.matches(':has(.xd)'));

function measure(details){
  // Taken with every other moving row laid out open and nothing shifted.
  const was=details.open,y=scrollY,bottom=()=>root.scrollHeight;
  details.open=false;const a=blocks.map(top),low=bottom();
  details.open=true;
  // At the end of the page the shorter layout pulls the scroll up with it.
  if(scrollY!==y)scrollTo({top:y,behavior:'instant'});
  const b=blocks.map(top);
  const li=details.closest('li'),summary=details.querySelector('summary');
  const row={li,to:was?1:0,at:was?1:0,speed:0,page:bottom()-low,
    tall:details.getBoundingClientRect().height-summary.getBoundingClientRect().height};
  row.shift=new Map(blocks.map((el,i)=>[el,b[i]-a[i]]));
  row.tall=Math.max(row.tall,...row.shift.values());
  // A blank sheet with a soft top edge travels with the rows below and hides the bullets.
  const cover=row.cover=document.createElement('div');cover.className='row-cover';
  cover.style.cssText='top:'+(summary.getBoundingClientRect().bottom-li.getBoundingClientRect().top)+'px;height:'+row.tall+'px';
  return row;
}
function draw(){
  let cut=0;
  for(const [details,row] of moving){
    row.cover.style.transform='translateY('+row.at*row.tall+'px)';
    details.style.setProperty('--open',row.at.toFixed(4));
    cut+=row.page*(1-row.at);
  }
  for(const el of blocks){
    let y=0;for(const row of moving.values())y-=row.shift.get(el)*(1-row.at);
    el.style.transform='translateY('+y+'px)';
  }
  // Near the end of the page there may be less left to scroll.
  const end=Math.max(0,room-cut);
  if(scrollY>end+.5)scrollTo({top:end,behavior:'instant'});
}
function plain(){for(const el of blocks)el.style.transform=''}
function finish(){
  cancelAnimationFrame(frame);frame=0;
  plain();
  for(const [details,row] of moving){
    details.open=!!row.to;details.style.removeProperty('--open');
    row.cover.remove();
  }
  moving.clear();
  root.style.overflowAnchor='';
}
function tick(now){
  // A late frame moves on by two frames at most, so a hiccup never shows as a leap.
  const dt=Math.min(.034,Math.max(.001,(now-then)/1000));then=now;
  let busy=false;
  for(const row of moving.values()){
    const off=row.at-row.to,push=row.speed+PULL*off,e=Math.exp(-PULL*dt);
    let at=row.to+(off+push*dt)*e;
    row.speed=(row.speed-PULL*push*dt)*e;
    if(at<0||at>1){at=Math.min(1,Math.max(0,at));row.speed=0}
    if(Math.abs(at-row.to)*row.tall<.3&&Math.abs(row.speed)*row.tall<12){at=row.to;row.speed=0}else busy=true;
    row.at=at;
  }
  draw();
  if(busy)frame=requestAnimationFrame(tick);else finish();
}
function toggle(details){
  if(still.matches){finish();details.open=!details.open;return}
  let row=moving.get(details);
  if(!row){
    plain();
    if(!moving.size){blocks=below();root.style.overflowAnchor='none';shown=innerWidth}
    row=measure(details);
    moving.set(details,row);row.li.append(row.cover);
    room=root.scrollHeight-innerHeight;
  }
  row.to=row.to?0:1;
  // It leaves at once instead of gathering speed first. On the way already, it keeps its speed and turns.
  if(!row.speed)row.speed=PULL*.8*(row.to-row.at);
  draw();
  if(!frame){then=performance.now();frame=requestAnimationFrame(tick)}
}
// A turned phone or a resized window lays everything out anew.
addEventListener('resize',()=>{if(moving.size&&innerWidth!==shown)finish()});
return {toggle};
})();
