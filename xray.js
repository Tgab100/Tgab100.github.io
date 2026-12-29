// See-through lens: the shell turns clear wherever the lens is.
//   <div class="xray" data-solid="…" data-clear="…" data-path="x,y x,y …"><canvas></canvas></div>
// Both pictures come from the same 3D camera, so they line up exactly. data-path is the
// lens's route over the product (0 to 1). The scroll carries it along, and a pointer or finger leads it.
// Nothing moves by itself: when the page is still, so is the lens.
(()=>{
'use strict';
const still=matchMedia('(prefers-reduced-motion:reduce)');
const load=src=>{const i=new Image();i.src=src;return i.decode().then(()=>i)};
const sheet=()=>document.createElement('canvas');
for(const root of document.querySelectorAll('.xray')){
  const canvas=root.querySelector('canvas'),g=canvas.getContext('2d');
  const hole=sheet(),h=hole.getContext('2d'),view=sheet(),v=view.getContext('2d');
  const path=root.dataset.path.split(' ').map(p=>p.split(',').map(Number));
  const edge=getComputedStyle(root).getPropertyValue('--lens-edge')||'#4f2ee8';
  const TAIL=9,tail=Array.from({length:TAIL},()=>({x:0,y:0}));
  let solid,clear,W=0,H=0,k=1,frame=0,seen=false,held=false,then=0,size=1,at={x:0,y:0},goal={x:0,y:0},away=0;
  // A smooth closed route through the points.
  const route=t=>{
    const n=path.length,f=((t%1)+1)%1*n,i=Math.floor(f),u=f-i,p=j=>path[(i+j+n)%n];
    const c=(a,b,c,d)=>.5*(2*b+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(3*b-a-3*c+d)*u*u*u);
    return {x:c(p(-1)[0],p(0)[0],p(1)[0],p(2)[0])*W,y:c(p(-1)[1],p(0)[1],p(1)[1],p(2)[1])*H};
  };
  function fit(){
    const r=root.getBoundingClientRect();if(!r.width)return;
    k=Math.min(devicePixelRatio||1,2,1600/r.width);
    for(const c of [canvas,hole,view]){c.width=Math.round(r.width*k);c.height=Math.round(r.height*k)}
    W=canvas.width;H=canvas.height;draw();
  }
  function shape(c,grow){
    // The lens and its tail, joined into one soft drop.
    const R=size*Math.min(W*.13,H*.34);
    c.beginPath();
    for(let i=TAIL-1;i>=0;i--){
      const p=tail[i],r=R*(1-.78*i/TAIL)+grow;if(r<=0)continue;
      c.moveTo(p.x+r,p.y);c.arc(p.x,p.y,r,0,7);
      if(i){const q=tail[i-1],s=R*(1-.78*(i-1)/TAIL)+grow,d=Math.hypot(q.x-p.x,q.y-p.y);
        if(d>1){const nx=-(q.y-p.y)/d,ny=(q.x-p.x)/d;
          c.moveTo(p.x+nx*r,p.y+ny*r);c.lineTo(q.x+nx*s,q.y+ny*s);c.lineTo(q.x-nx*s,q.y-ny*s);c.lineTo(p.x-nx*r,p.y-ny*r);c.closePath()}}
    }
    c.fill('nonzero');
  }
  function draw(){
    if(!solid||!W)return;
    h.clearRect(0,0,W,H);h.fillStyle='#000';shape(h,0);
    v.globalCompositeOperation='copy';v.drawImage(clear,0,0,W,H);
    v.globalCompositeOperation='destination-in';v.drawImage(hole,0,0);
    g.globalCompositeOperation='copy';g.drawImage(solid,0,0,W,H);
    // A fine bright edge, only where it crosses the shell.
    g.globalCompositeOperation='source-atop';g.fillStyle=edge;shape(g,2.2*k);
    g.globalCompositeOperation='destination-out';g.drawImage(hole,0,0);
    g.globalCompositeOperation='lighter';g.drawImage(view,0,0);
    g.globalCompositeOperation='source-over';
  }
  function tick(now){
    frame=0;
    const dt=Math.min(40,now-(then||now));then=now;
    const pull=(ms)=>1-Math.exp(-dt/ms);
    if(!held)goal=route(away);
    size+=(1-size)*pull(120);
    at.x+=(goal.x-at.x)*pull(held?55:90);at.y+=(goal.y-at.y)*pull(held?55:90);
    let lead=at;
    for(const p of tail){p.x+=(lead.x-p.x)*pull(38);p.y+=(lead.y-p.y)*pull(38);lead=p}
    draw();
    const end=tail[TAIL-1],off=Math.abs(goal.x-at.x)+Math.abs(goal.y-at.y)+Math.abs(end.x-at.x)+Math.abs(end.y-at.y);
    if(seen&&(off>.5||size<.995))frame=requestAnimationFrame(tick);
  }
  const wake=()=>{if(seen&&solid&&!frame&&!still.matches){then=0;frame=requestAnimationFrame(tick)}};
  const place=e=>{const r=root.getBoundingClientRect();goal={x:(e.clientX-r.left)*k,y:(e.clientY-r.top)*k}};
  root.addEventListener('pointermove',e=>{held=true;place(e);wake()});
  root.addEventListener('pointerdown',e=>{held=true;place(e);wake()});
  for(const n of ['pointerleave','pointercancel','pointerup'])root.addEventListener(n,e=>{if(n!=='pointerup'||e.pointerType!=='mouse'){held=false;wake()}});
  addEventListener('scroll',()=>{if(!solid)return;const r=root.getBoundingClientRect();away=-.6*Math.min(0,(r.top-root.dataset.top)/innerHeight);wake()},{passive:true});
  Promise.all([load(root.dataset.solid),load(root.dataset.clear)]).then(([a,b])=>{
    solid=a;clear=b;root.dataset.top=root.getBoundingClientRect().top+scrollY;fit();
    const s=route(0);
    at={...s};for(const p of tail)Object.assign(p,s);
    draw();
    root.classList.add('ready');
    new ResizeObserver(fit).observe(root);
    new IntersectionObserver(([e])=>{seen=e.isIntersecting;wake()}).observe(root);
  }).catch(()=>{});
}
})();
