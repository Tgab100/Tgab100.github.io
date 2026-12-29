// Portfolio controls around the shared 3D engine in model3d.js.
(() => {
'use strict';
const reduced = Motion.still;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const radians = Math.PI / 180;

// Models, exploded views and labels come from the Project Viewer. models/ and model3d.js are
// written by its publisher, so change them there. This file only holds the page controls.
let catalog;
async function loadModel(name,cache='default'){
  // Forget a failed list, so the next attempt downloads it again.
  catalog??=fetch('models/index.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Model list unavailable');return r.json()})
    .catch(error=>{catalog=null;throw error});
  const entry=(await catalog)[name];
  if(!entry)throw Error('Unknown model '+name);
  const response=await fetch('models/'+entry.model,{cache});
  if(!response.ok)throw Error('Model unavailable');
  // Unpacking a model is heavy, so let any card or tab movement finish first.
  await Motion.idle();
  return Model3D.readPublicModel(response);
}

// Measure the full yaw sweep at the starting elevation once in model space.
// The live rotation only changes the viewing matrix, never the scale.
function cameraTrack(path,parts,homePitch){
  const sin=Math.sin(homePitch),cos=Math.cos(homePitch);
  const boxes=path.poses.map(pose=>{
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    parts.forEach((p,i)=>{
      for(let j=0;j<3;j++){
        const x=p.center[j]+pose[i][j];
        min[j]=Math.min(min[j],x-p.span[j]/2);max[j]=Math.max(max[j],x+p.span[j]/2);
      }
    });
    return min.map((v,j)=>(v+max[j])/2);
  });
  const last=boxes.length-1;
  const track=path.poses.map((pose,i)=>{
    const center=boxes[i].map((x,j)=>i===0||i===last?x:(boxes[i-1][j]+2*x+boxes[i+1][j])/4);
    let width=0,height=0;
    parts.forEach((p,k)=>{
      const [x,y,z]=center.map((c,j)=>Math.abs(p.center[j]+pose[k][j]-c)+p.span[j]/2);
      const reach=Math.hypot(x,z);
      width=Math.max(width,reach);height=Math.max(height,y*cos+reach*sin);
    });
    return [...center,width*1.04,height*1.08];
  });
  // Keep the pullback monotonic, and anticipate large moves.
  for(const axis of [3,4]){
    for(let i=1;i<=last;i++)track[i][axis]=Math.max(track[i][axis],track[i-1][axis]);
    for(let i=last-1;i>0;i--)track[i][axis]=Math.max(track[i][axis],track[i+1][axis]*.88);
  }
  return track;
}

// Each label has a fixed 3D offset from its attachment point in millimeters.
// The optional anchor selects a specific point instead of the part center.
function makeCallouts(root,engine,labels){
  const layer=document.createElement('div');
  layer.className='part-layer';
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('aria-hidden','true');
  layer.append(svg);
  // On a phone only these names fit. Full screen shows them all.
  const main=root.dataset.names?.split(', ')||labels.map(row=>row.text);
  const byName=new Map(engine.parts.map(p=>[p.n,p]));
  const annotations=labels.map(row=>{
    const text=document.createElement('span');
    text.textContent=row.text;
    text.className=main.includes(row.text)?'':'extra';
    layer.append(text);
    const line=document.createElementNS(ns,'path');
    line.setAttribute('class',text.className);
    svg.append(line);
    const part=byName.get(row.part),anchor=row.anchor||part.center;
    return {part,anchor,point:anchor.map((v,k)=>v+row.offset[k]),text,line};
  });
  layer.className+=' off';
  layer.hidden=true;
  root.append(layer);
  let hiddenAt=0;
  return function(show){
    if(show){layer.hidden=false;layer.classList.remove('off');hiddenAt=0}
    else{
      // Keep the labels on their parts while they fade.
      if(layer.hidden)return;
      hiddenAt||=performance.now();
      layer.classList.add('off');
      if(performance.now()-hiddenAt>Motion.fast){layer.hidden=true;return}
    }
    const [w,h]=engine.size;
    // Measure before writing transforms so a render only needs one layout pass.
    const widths=annotations.map(a=>a.text.offsetWidth);
    // Project both ends through the same camera and part position. The text
    // stays upright, centered at the projected point, with no screen-space layout.
    for(const [i,{part,anchor,point,text,line}] of annotations.entries()){
      const [ax,ay]=engine.project(part,anchor);
      let [x,y]=engine.project(part,point);
      // Keep the whole name on screen; its line follows.
      const edgeGap=widths[i]/2+8;
      if(x>-widths[i]&&x<w+widths[i])x=Math.max(edgeGap,Math.min(w-edgeGap,x));
      const visible=x>=0&&x<=w&&y>=0&&y<=h&&ax>=0&&ax<=w&&ay>=0&&ay<=h;
      text.style.visibility=line.style.visibility=visible?'':'hidden';
      if(!visible)continue;
      text.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
      // Trim the leader at the edge of the lettering, never through the name.
      const dx=ax-x,dy=ay-y;
      const edge=1/Math.max(1,Math.abs(dx)/(widths[i]/2+4),Math.abs(dy)/12);
      line.setAttribute('d','M'+(x+dx*edge)+' '+(y+dy*edge)+' L'+ax+' '+ay);
    }
  };
}

function setup(root) {
  const surface=root.querySelector('.orbit-surface');
  const canvas=root.querySelector('canvas');
  const poster=root.querySelector('img');
  const reset=root.querySelector('.orbit-reset');
  const start=root.dataset.angle.split(' ').map(Number);
  let yaw=start[0]*radians, pitch=start[1]*radians, zoom=1;
  let target=0, frame=0;
  let engine, model, track, loading=false, visible=false, fallback=false, final=false;
  const pointers=new Map();
  let gesture,callouts;
  // Horizontal and vertical centre of the home silhouette (mm), then its fit factor.
  const [photoX,photoY,fit]=(root.dataset.portrait||'0 0 1').split(' ').map(Number);
  const effects=document.createElement('div');
  effects.className='effects';
  const icon=(shape,size=21)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+shape+'</svg>';
  effects.innerHTML='<button type="button" class="explode">'+icon('<path d="m12 3 7 3.5-7 3.5-7-3.5ZM5 12l7 3.5 7-3.5M5 17.5l7 3.5 7-3.5"/>',20)+'<b>Explode</b></button>'+
    (root.hasAttribute('data-shell')?'<button type="button" class="glass" aria-label="Transparent shell" title="Transparent shell" aria-pressed="false">'+
      icon('<path d="M11 2.5q1-.6 2 0l7 4q1 .6 1 1.7v7.6q0 1.1-1 1.7l-7 4q-1 .6-2 0l-7-4q-1-.6-1-1.7V8.2q0-1.1 1-1.7Z"/>'+
        '<path d="M3.3 7 12 12l8.7-5M12 12v10"/>'+
        '<path d="M3.3 17 12 12l8.7 5M12 2v10" stroke-width="1.4" stroke-dasharray="1.5 2.6" opacity=".86"/>',22)+
      '<span>Transparent</span></button>':'');
  const explode=effects.querySelector('.explode');
  const glass=effects.querySelector('.glass');
  const enabled=b=>b?.getAttribute('aria-pressed')==='true';
  for(const b of effects.querySelectorAll('[aria-pressed]'))b.addEventListener('click',()=>{
    b.setAttribute('aria-pressed',!enabled(b));
    if(b===glass)applyGlass(true);
    request();
  });
  explode.setAttribute('aria-pressed','false');
  explode.onclick=toggle;

  const tools=root.querySelector('.orbit-tools');
  tools.prepend(reset);
  // Said by screen readers, because these keys have no button.
  const keys=document.createElement('span');
  keys.className='spoken';
  keys.id=root.id+'-keys';
  keys.textContent='Arrow keys rotate. Plus and minus zoom. Home resets.';
  const hint=document.createElement('span');
  hint.className='drag-hint';
  hint.textContent='Drag to rotate';
  hint.setAttribute('aria-hidden','true');
  const controls=document.createElement('div');
  controls.className='orbit-controls';
  controls.append(tools,effects);
  const status=document.createElement('span');
  status.className='dock-status';
  status.setAttribute('role','status');
  root.append(controls,keys,hint,status);
  let statusTimer;
  function announce(message){
    if(!controls.offsetHeight)return;
    clearTimeout(statusTimer);
    status.textContent=message;
    statusTimer=setTimeout(()=>status.textContent='',1200);
  }
  function dismissHint(){root.classList.add('interacted')}
  root.addEventListener('pointerdown',dismissHint,{once:true});
  root.addEventListener('click',dismissHint,{once:true});
  // Pan is stored as fractions of the viewport so expansion and resize keep the framing.
  let panX=0,panY=0;
  function translate(x,y){
    panX=clamp(x,-.46,.46);
    panY=clamp(y,-.44,.44);
  }

  function request(){
    if(visible && engine && !frame) frame=requestAnimationFrame(()=>{
      frame=0;
      if(!engine)return;
      engine.st.az=yaw/radians;engine.st.el=pitch/radians;
      engine.request();
    });
  }
  // The shell fades between solid and clear. The engine reads options.fade on every redraw.
  const options={controls:false,shadow:null,fade:1,frame:framing,onRender:drawn,
    pixelRatio:w=>Math.min(devicePixelRatio||1,2,1600/Math.max(1,w))};
  let stopGlass=()=>{};
  function applyGlass(animate){
    if(!engine)return;
    stopGlass();
    const mine=engine,from=options.fade,to=enabled(glass)?.24:1;
    stopGlass=Motion.tween(animate&&from!==to?Motion.base:0,t=>{
      if(engine!==mine)return;
      options.fade=from+(to-from)*t;
      for(const p of engine.parts)if(p.shell)p.fade=options.fade<.995;
      engine.request(true);
    });
  }
  // The room the model has in the page, kept while it is full screen so it can fly back to exactly there.
  let inlineRoom=null,lastFrame=null;
  // On mobile, frame the model above the dock, including the safe area.
  function room(w,h){
    if(inlineRoom&&w===inlineRoom.w&&h===inlineRoom.h)return inlineRoom;
    const labelMargin=w>h ? 24 : 12;
    const dockSpace=controls.offsetHeight ? h-controls.offsetTop+labelMargin : 0;
    const compact=w<=940 || h<410;
    const top=dockSpace ? 30 : compact ? 53 : 20;
    const bottom=dockSpace || (compact ? 33 : 42);
    return {w,h,top,bottom,view:Math.max(.52,1-(top+bottom)/h)};
  }
  // Where the model's home view sits in the frame, known before the model has loaded, so a picture
  // can land exactly on it. data-home, in mm: camera half width and height, then the silhouette's
  // width, height and centre height.
  if(root.dataset.home)root.homeBox=()=>{
    const [halfWidth,halfHeight,wide,tall,up]=root.dataset.home.split(' ').map(Number);
    const w=canvas.clientWidth,h=canvas.clientHeight,{top,bottom,view}=room(w,h);
    const scale=.5*fit*Math.min(w/halfWidth,h*view/halfHeight);
    return {x:w/2-wide*scale/2,y:h/2+(top-bottom)/2-(up+tall/2)*scale,w:wide*scale,h:tall*scale};
  };
  // Reserve space for controls using only the viewport and assembly progress.
  // Dragging the part never changes zoom, even if the projected bounds change.
  function framing(view3d){
    const {w,h,progress,path,parts}=view3d;
    lastFrame=view3d;
    track??=cameraTrack(path,parts,start[1]*radians);
    const i=Math.min(Math.floor(progress),path.steps.length-1),t=progress-i;
    const [x,y,z,halfWidth,halfHeight]=track[i].map((v,j)=>v+(track[i+1][j]-v)*t);
    const {top,bottom,view}=room(w,h);
    // Fade the small home offset as the model turns or opens. Keep orbit scale fixed.
    const nearHome=Math.max(0,1-progress);
    const blend=nearHome*nearHome*(3-2*nearHome);
    const focus=blend*Math.max(0,Math.cos(yaw-start[0]*radians)*Math.cos(pitch-start[1]*radians))**8;
    const scale=.5*zoom*(1+(fit-1)*blend)*Math.min(w/halfWidth,h*view/halfHeight);
    return {center:[x,y,z],scale,x:panX*w-photoX*scale*focus,
      y:-((top-bottom)/(2*h)+panY)*h-photoY*scale*focus};
  }
  function drawn(){
    // Part labels show whenever the model is fully open.
    callouts(engine.amount===1);
    root.classList.toggle('exploding',engine.amount>0);
    root.classList.toggle('zoomed',zoom>1.01);
    root.classList.toggle('panned',!!(panX||panY));
    root.classList.toggle('moved',zoom!==1||!!(panX||panY)||Math.cos(yaw-start[0]*radians)<.9999||Math.abs(pitch-start[1]*radians)>.01);
    root.classList.add('ready');
  }
  function showPoster(){
    root.classList.toggle('exploding',!!target);
    root.classList.remove('ready');
    if(callouts)callouts(false);
    poster.src=target ? root.dataset.open : root.dataset.closed;
  }
  function start3d(){
    root.querySelector('.part-layer')?.remove();
    track=null;
    const {model:data,buffer}=model;
    // Four assemblies share this page, so each keeps a modest drawing buffer.
    engine=Model3D.createEngine(canvas,data,buffer,()=>{},()=>{},options);
    callouts=makeCallouts(root,engine,data.labels);
    // First paint, Reset and the generated fallback use the same camera.
    engine.st.az=yaw/radians;engine.st.el=pitch/radians;
    applyGlass();
    // Explode tapped while the picture was still standing in: play it now, rather than jump to the end.
    if(target)engine.toStep(engine.path.steps.length,{instant:!root.querySelector('.held')});
    engine.active(visible);
  }
  async function init(){
    if(loading || engine || final)return;
    loading=true;
    try{
      if(!window.DecompressionStream){final=true;throw Error('Compression API unavailable')}
      // Retry a failed download once. After that, scrolling back to the model tries again.
      model??=await loadModel(root.dataset.model,fallback?'reload':'default').catch(async()=>{
        await new Promise(done=>setTimeout(done,1000));
        return loadModel(root.dataset.model,'reload');
      });
      final=true;
      start3d();
      final=fallback=false;
      root.classList.remove('stills');
      reset.hidden=false;
      // Fetch the stand-ins for the other models that share this stage.
      root.closest('.ip')?.querySelectorAll('.orbit[data-pose]').forEach(other=>{if(other!==root)other.standIn?.()});
      surface.setAttribute('aria-describedby',keys.id);
      request();
    }catch(error){
      console.warn('Using assembly stills',error);
      fallback=true;
      root.classList.add('stills');
      reset.hidden=true;
      showPoster();
    }finally{
      loading=false;
    }
  }
  // The stage is about to show this model: draw it at once, or stand its own picture in until it can be.
  root.arrive=()=>{
    root.classList.add('landed');
    visible=true;
    if(!root.classList.contains('ready')&&!fallback&&root.homeBox&&!root.querySelector('.held')){
      const box=root.homeBox(),held=document.createElement('div');
      held.className='held';
      held.style.cssText='left:'+box.x+'px;top:'+box.y+'px;width:'+box.w+'px;height:'+box.h+'px';
      held.append(root.pose||standIn());
      surface.append(held);
      const watch=new MutationObserver(()=>{
        if(!root.matches('.ready,.stills'))return;
        watch.disconnect();
        requestAnimationFrame(()=>requestAnimationFrame(()=>held.remove()));
      });
      watch.observe(root,{attributes:true,attributeFilter:['class']});
    }
    init();
    engine?.active(true);
    request();
  };
  function standIn(){
    if(!root.dataset.pose)return new Image();
    root.pose??=Object.assign(new Image(),{src:root.dataset.pose,alt:''});
    root.pose.decode().catch(()=>{});
    return root.pose;
  }
  root.standIn=standIn;
  const observer=new IntersectionObserver(entries=>{
    // A deep link can reveal and scroll to a hidden panel in one frame.
    visible=entries[entries.length-1].isIntersecting;
    if(visible)init();
    engine?.active(visible);
    request();
  },{rootMargin:'200px'});
  observer.observe(root);
  new ResizeObserver(request).observe(root);
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    engine?.active(false);engine=null;
    showPoster();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    if(model){start3d();request()}
  });
  function toggle(){
    target=1-target;
    explode.setAttribute('aria-pressed',String(!!target));
    surface.setAttribute('aria-pressed',String(!!target));
    if(fallback)showPoster();
    engine?.toStep(target?engine.path.steps.length:0);
    request();
  }
  function changed(){
    dismissHint();
    request();
  }
  // Camera moves from a button or key glide. A finger on the model takes over at once.
  let stopCamera=()=>{},goal=null;
  function flyTo(next,ms){
    stopCamera();
    const from={yaw,pitch,zoom,panX,panY};
    goal={...(goal||from),...next};
    goal.pitch=clamp(goal.pitch,-Math.PI/2,Math.PI/2);
    goal.zoom=clamp(goal.zoom,.5,3);
    goal.panX=clamp(goal.panX,-.46,.46);
    goal.panY=clamp(goal.panY,-.44,.44);
    const to=goal,mix=(k,t)=>from[k]+(to[k]-from[k])*t;
    stopCamera=Motion.tween(ms,t=>{
      yaw=mix('yaw',t);pitch=mix('pitch',t);zoom=mix('zoom',t);
      panX=mix('panX',t);panY=mix('panY',t);
      if(t===1)goal=null;
      request();
    });
  }
  function takeOver(){stopCamera();goal=null}
  function home(){
    // Turn back the short way round.
    const turn=2*Math.PI,first=start[0]*radians;
    flyTo({yaw:first+Math.round((yaw-first)/turn)*turn,pitch:start[1]*radians,zoom:1,panX:0,panY:0},Motion.move);
    announce('View reset');
  }
  reset.addEventListener('click',home);
  const expand=root.querySelector('.expand-view');
  let returnY=0,trip=null;
  // Full screen: the colored stage grows out of its place in the page while the model, drawn at full
  // size from the first frame, travels from where it was. Closing is the same way back.
  function voyage(open,done){
    const from=trip;
    const read=el=>{const s=getComputedStyle(el);return {transform:s.transform,...(el===from?.stage?{borderRadius:s.borderRadius}:{})}};
    const now=from&&new Map(from.list.map(([el])=>[el,read(el)]));
    from?.list.forEach(([,a])=>a.cancel());
    const box=root._marker.getBoundingClientRect(),W=root.clientWidth,H=root.clientHeight;
    const still=Motion.off('view')||!engine||!lastFrame||!inlineRoom||Math.abs(box.width-2-inlineRoom.w)>1||Math.abs(box.height-2-inlineRoom.h)>1;
    if(still){finishTrip();return done()}
    const small=framing({...lastFrame,w:inlineRoom.w,h:inlineRoom.h}),large=framing({...lastFrame,w:canvas.clientWidth,h:canvas.clientHeight});
    const k=small.scale/large.scale;
    const x=box.left+1+inlineRoom.w/2+small.x-k*(canvas.clientWidth/2+large.x);
    const y=box.top+1+inlineRoom.h/2-small.y-k*(canvas.clientHeight/2-large.y);
    let stage=from?.stage;
    if(!stage){stage=document.createElement('div');stage.className='stage-flight';root.prepend(stage)}
    root.classList.add('in-flight-full','landed');
    // The engine measures the canvas on screen; while it travels, it must draw at its resting size.
    canvas.getBoundingClientRect=()=>new DOMRect(0,0,canvas.clientWidth,canvas.clientHeight);
    const sx=box.width/W,sy=box.height/H,round=parseFloat(getComputedStyle(root._marker).borderTopLeftRadius)||0;
    const pieces=[[stage,{transform:'translate('+box.left+'px,'+box.top+'px) scale('+sx+','+sy+')',borderRadius:round/sx+'px / '+round/sy+'px'},{transform:'none',borderRadius:'0px / 0px'}]];
    const shift={transform:'translate('+x+'px,'+y+'px) scale('+k+')'};
    for(const el of [canvas,root.querySelector('.part-layer')])if(el)pieces.push([el,shift,{transform:'none'}]);
    // The buttons go with it, from their old places to their new ones.
    for(const [el,at] of root._places){
      const r=el.getBoundingClientRect();
      if(r.width)pieces.push([el,{transform:'translate('+(box.left+at.x-r.left)+'px,'+(box.top+at.y-r.top)+'px)'},{transform:'none'}]);
    }
    const ms=open?460:380;
    Motion.busy(ms);
    const list=pieces.map(([el,a,b])=>[el,el.animate([now?.get(el)||(open?a:b),open?b:a],{duration:ms,easing:Motion.SLIDE,fill:'both'})]);
    const mine=trip={stage,list};
    list[0][1].finished.then(()=>{if(trip===mine){finishTrip();done()}},()=>{});
  }
  function finishTrip(){
    trip?.list.forEach(([,a])=>a.cancel());
    trip?.stage.remove();trip=null;
    root.classList.remove('in-flight-full');
    delete canvas.getBoundingClientRect;
  }
  // Redraw in this very frame: a resized canvas is empty until it is drawn again.
  function redraw(){visible=true;engine?.active(true);request()}
  root.redraw=redraw;
  function setExpanded(open){
    expand.setAttribute('aria-label',open?'Close expanded view':'Expand view');
    expand.setAttribute('aria-expanded',String(open));
    if(!open)return voyage(false,collapse);
    if(root._marker)return voyage(true,()=>{});
    returnY=window.scrollY;
    document.documentElement.style.overflowAnchor='none';
    const at=root.getBoundingClientRect();
    inlineRoom=null;
    inlineRoom=room(canvas.clientWidth,canvas.clientHeight);
    root._places=(getComputedStyle(controls).display==='contents'?[...tools.children,...effects.children]:[controls]).map(el=>{const r=el.getBoundingClientRect();return [el,{x:r.left-at.left,y:r.top-at.top}]});
    Motion.lock(true);
    if(root.classList.contains('ready'))root.classList.add('landed');
    // Full screen keeps the project's own color.
    for(const name of ['--tint','--soft'])root.style.setProperty(name,getComputedStyle(root).getPropertyValue(name));
    const marker=document.createElement('div');
    marker.className='orbit placeholder';
    root.before(marker);
    root._marker=marker;
    root.classList.add('expanded');
    document.documentElement.classList.add('viewing');
    root.setAttribute('role','dialog');
    root.setAttribute('aria-modal','true');
    root.setAttribute('aria-label','3D assembly');
    document.body.append(root);
    for(const child of document.body.children){
      if(child!==root && !child.inert){child.inert=true;child.dataset.orbitInert=''}
    }
    surface.focus({preventScroll:true});
    redraw();
    voyage(true,()=>{});
  }
  function collapse(){
    Motion.lock(false);
    root.classList.remove('expanded');
    document.documentElement.classList.remove('viewing');
    for(const child of document.querySelectorAll('[data-orbit-inert]')){
      child.inert=false;delete child.dataset.orbitInert;
    }
    root.removeAttribute('role');
    root.removeAttribute('aria-modal');
    root.removeAttribute('aria-label');
    root._marker.replaceWith(root);
    root._marker=null;inlineRoom=null;
    root.style.removeProperty('--tint');root.style.removeProperty('--soft');
    // Restore layout and scroll together, before the next frame is painted.
    window.scrollTo({top:returnY,behavior:'instant'});
    document.documentElement.style.overflowAnchor='';
    expand.focus({preventScroll:true});
    redraw();
  }
  expand.addEventListener('click',()=>setExpanded(expand.getAttribute('aria-expanded')!=='true'));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && root.classList.contains('expanded')){e.preventDefault();if(expand.getAttribute('aria-expanded')==='true')setExpanded(false)}
  });
  root.addEventListener('wheel',event=>{
    if(!event.ctrlKey || fallback || !event.cancelable)return;
    event.preventDefault();
    const amount=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?root.clientHeight:1);
    takeOver();
    zoom=clamp(zoom*Math.exp(-amount*.0025),.5,3);changed();
  },{passive:false});
  // Pointer capture keeps a drag distinct from a tap, even outside the canvas.
  function pair(){
    const [a,b]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function begin(drag,move){
    const p=pointers.size===2?pair():pointers.values().next().value;
    gesture={...p,yaw,pitch,zoom,panX,panY,drag,move};
    trail=[];
  }
  let trail=[];
  surface.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
    takeOver();
    surface.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    begin(pointers.size===2,e.ctrlKey);
  });
  surface.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const w=surface.clientWidth,h=surface.clientHeight;
    if(pointers.size===2){
      if(fallback)return;
      const p=pair();
      zoom=clamp(gesture.zoom*p.span/gesture.span,.5,3);
      const rect=surface.getBoundingClientRect();
      const factor=zoom/gesture.zoom;
      const cx=(gesture.x-rect.left)/w-.5,cy=(gesture.y-rect.top)/h-.5;
      translate(gesture.panX+(p.x-gesture.x)/w+(cx-gesture.panX)*(1-factor),
                gesture.panY+(p.y-gesture.y)/h+(cy-gesture.panY)*(1-factor));
      changed();
      return;
    }
    const x=e.clientX-gesture.x,y=e.clientY-gesture.y;
    if(!gesture.drag && Math.hypot(x,y)<(e.pointerType==='mouse'?5:9))return;
    gesture.drag=true;
    if(fallback)return;
    if(gesture.move){
      translate(gesture.panX+x/w,gesture.panY+y/h);
    }else{
      const speed=Math.PI/Math.max(170,w*.58);
      yaw=gesture.yaw-x*speed;
      const sideways=e.pointerType==='touch'&&!root.classList.contains('expanded');
      if(!sideways)pitch=clamp(gesture.pitch+y*speed,-Math.PI/2,Math.PI/2);
      const now=performance.now();
      trail=trail.filter(p=>now-p.t<80);
      trail.push({t:now,yaw,pitch});
    }
    changed();
  });
  function end(e){
    if(!pointers.delete(e.pointerId))return;
    if(pointers.size===1){
      begin(true,e.ctrlKey);
    }else if(!gesture.drag&&e.type==='pointerup'&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<=9){
      toggle();
    }else if(e.type==='pointerup'&&trail.length>1&&performance.now()-trail.at(-1).t<50){
      // Let go while turning and the model coasts to a stop.
      const a=trail[0],b=trail.at(-1),dt=Math.max(8,b.t-a.t),most=.009;
      stopCamera=Motion.coast([clamp((b.yaw-a.yaw)/dt,-most,most)*100,clamp((b.pitch-a.pitch)/dt,-most,most)*100],([x,y])=>{
        yaw+=x/100;pitch=clamp(pitch+y/100,-Math.PI/2,Math.PI/2);request();
      });
      trail=[];
    }
  }

  for(const event of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(event,end);
  // Assistive technologies and native keyboard activation generate clicks without a pointer.
  surface.addEventListener('click',e=>{if(!e.detail)toggle()});
  surface.addEventListener('keydown',e=>{
    if(fallback)return;
    if(e.ctrlKey && e.key.startsWith('Arrow')){
      e.preventDefault();
      const at=goal||{panX,panY};
      dismissHint();
      flyTo({panX:at.panX+((e.key==='ArrowRight')-(e.key==='ArrowLeft'))*.05,
             panY:at.panY+((e.key==='ArrowDown')-(e.key==='ArrowUp'))*.05},Motion.base);
      return;
    }
    const at=goal||{yaw,pitch,zoom};
    let next;
    switch(e.key){
      case 'ArrowLeft': next={yaw:at.yaw+.16}; break;
      case 'ArrowRight': next={yaw:at.yaw-.16}; break;
      case 'ArrowUp': next={pitch:at.pitch-.16}; break;
      case 'ArrowDown': next={pitch:at.pitch+.16}; break;
      case '+': case '=': next={zoom:at.zoom*1.15}; break;
      case '-': next={zoom:at.zoom/1.15}; break;
      case 'Home': e.preventDefault(); home(); return;
      default:return;
    }
    e.preventDefault();dismissHint();flyTo(next,Motion.base);
  });
}
document.querySelectorAll('.orbit').forEach(setup);

// Start with the primary pointer, then follow the actual input on hybrid devices.
const coarse=matchMedia('(pointer: coarse)');
let usingTouch;
function updateControls(touch){
  if(touch===usingTouch)return;
  usingTouch=touch;
  document.documentElement.toggleAttribute('data-touch',touch);
}
updateControls(coarse.matches);
coarse.addEventListener('change',e=>updateControls(e.matches));
document.addEventListener('pointerdown',e=>{
  if(e.pointerType)updateControls(e.pointerType!=='mouse');
},true);
})();
