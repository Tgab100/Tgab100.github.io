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

// Where each name's line touches its part, in the assembled model's millimeters: a spot that can be seen
// at the starting tilt with a clear way out to the side. A part without one here uses its own middle.
const SPOTS={
  falcon:{'Lid':[-21.2,55.9,44.7],'6S battery':[-30.6,29.4,31.3],'Power connector':[-7.1,6.6,115.3],'Propeller':[181.2,17.9,-54.1],
    'Motor':[152.6,15.4,-45.4],'Camera':[-7.1,21.2,-98.5],'Bottom housing':[-7.1,-7.1,-2.4],'Left housing':[-35.8,34.1,77.6]},
  skyhopper:{'Top shell':[-21.2,41.2,-11.8],'Propeller':[157.6,28.4,-63.5],'Motor':[152.6,24.8,-73.6],'Rear arm':[-82.1,8.6,82.1],'Camera':[-2.4,21.2,-98.5]},
  'five-inch':{'Top plate':[11.8,32.6,35.3],'Propeller':[101.2,29.5,-101.2],'Motor':[-105.9,18.6,77.6],'Flight controller':[2.4,17.2,2.4],
    'Baseplate':[21.2,7.1,68.2],'Camera':[7.1,22.3,91.8]},
  'smart-pot':{'Outer shell':[-63.5,70.3,-77.6],'Controller':[11.8,101.2,-74],'Electrical box cover':[-2.4,54.1,-91.6],'Carrier pot':[-63.5,124.7,-68.2],
    'Load cell':[-76,101.5,-30.5],'Drain plate':[-35.3,-3,-21.2],'Water basin':[44.7,-62.2,54.1],'Pump':[-76,41.2,20.3],'Battery':[-59.8,58.8,-59.8]},
};
// On a phone the names stand above and below, so some parts have a clearer way out at another spot.
// A fourth number of -1 keeps that name above the model.
const SPOTS_ROWS={
  falcon:{'6S battery':[11.8,38.8,-25.2],'Bottom housing':[7.1,-21.2,35.3],'Left housing':[-35.8,15.3,63.5]},
  skyhopper:{'Propeller':[195.3,33.1,-54.1,-1],'Top shell':[-25.9,27.1,35.3],'Motor':[162.1,24.8,-78.4],'Rear arm':[-119.7,8.6,110.3]},
  'five-inch':{'Camera':[-2.4,22.3,96.5,-1],'Baseplate':[16.5,7.1,30.6],'Top plate':[-7.1,32.6,-11.8],'Motor':[-115.3,18.6,82.4]},
};
// Part names stand around the model, each joined to its part by a thin line, the way a drawing calls
// out parts. Beside it in two columns, or above and below it in two rows when the model fills the width.
// Names never overlap each other, and at the starting tilt they stay off the model all the way round.
// area(w,h) gives {rows, edge, first, last, lo, hi}: the outer edges for columns, the two heights for
// rows, and how far along they may go.
function makeCallouts(root,engine,labels,area){
  const layer=document.createElement('div');
  layer.className='part-layer off';
  const ns='http://www.w3.org/2000/svg';
  const make=(tag,parent)=>{const el=document.createElementNS(ns,tag);parent.append(el);return el};
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('aria-hidden','true');
  layer.append(svg);
  const byName=new Map(engine.parts.map(p=>[p.n,p]));
  const names=labels.map(row=>{
    const text=document.createElement('span'),group=make('g',svg);
    text.textContent=row.text;
    layer.append(text);
    const edge=make('path',group),line=make('path',group),dot=make('circle',group);
    edge.setAttribute('class','edge');
    for(const path of [edge,line])path.setAttribute('pathLength',1);
    dot.setAttribute('r',2.5);
    const part=byName.get(row.part);
    return {part,anchor:SPOTS[root.dataset.model]?.[row.text]||row.anchor||part.center,rowAnchor:SPOTS_ROWS[root.dataset.model]?.[row.text],text,group,lines:[edge,line],dot,side:0,y:null,movedAt:0,alpha:1};
  });
  layer.hidden=true;
  root.append(layer);
  const AWAY=130;
  let arriving=0,hiddenAt=0,last=0,fresh=true,sizes=null,measured='';
  // The nearest places to where the names want to be that leave a clear gap between them.
  function spread(list,rows,lo,hi){
    const size=n=>rows?n.width+16:n.height+(layer.classList.contains('narrow')?11:18),groups=[];
    let along=0;
    const at=list.map((n,i)=>along+=i?(size(list[i-1])+size(n))/2:0);
    list.forEach((n,i)=>{
      groups.push({sum:(rows?n.ax:n.ay)-at[i],count:1});
      while(groups.length>1&&groups.at(-2).sum/groups.at(-2).count>groups.at(-1).sum/groups.at(-1).count){
        const g=groups.pop();groups.at(-1).sum+=g.sum;groups.at(-1).count+=g.count;
      }
    });
    const least=lo+(rows?list[0].width/2:0),most=hi-at.at(-1)-(rows?list.at(-1).width/2:0);let i=0;
    for(const g of groups)for(let k=0;k<g.count;k++,i++)
      list[i].want=Math.max(least,Math.min(most,g.sum/g.count))+at[i];
  }
  return function(show){
    const now=performance.now();
    if(show){
      if(layer.hidden){layer.hidden=false;fresh=true;layer.offsetWidth}
      hiddenAt=0;
    }else{
      // Keep the names on their parts while they fade.
      if(layer.hidden)return;
      hiddenAt||=now;
      layer.classList.add('off');
      if(now-hiddenAt>Motion.fast){layer.hidden=true;return}
    }
    const [w,h]=engine.size,{rows,edge,first,last:end,lo,hi}=area(w,h);
    // Measuring text is slow, so only when the stage changes.
    const key=w+' '+h+root.classList.contains('expanded');
    if(measured!==key){measured=key;layer.classList.toggle('narrow',w<700&&!rows);sizes=names.map(n=>[n.text.offsetWidth,n.text.offsetHeight]);fresh=true}
    const on=names.filter((n,i)=>([n.width,n.height]=sizes[i])[0]>0);
    if(!on.length)return;
    for(const n of on)[n.ax,n.ay]=engine.project(n.part,rows&&n.rowAnchor||n.anchor);
    // The nearer side, keeping it until the part has clearly crossed the middle, and never everything
    // on one side, or more in a row than fits.
    const lean=n=>rows&&n.rowAnchor?.[3]?n.rowAnchor[3]*h:(rows?n.ay-(first+end)/2:n.ax-w/2)+(fresh?0:n.side*(rows?14:26));
    const across=[...on].sort((a,b)=>lean(a)-lean(b)),count=on.length,own=across.filter(n=>lean(n)<0).length;
    const full=list=>list.reduce((sum,n)=>sum+n.width+16,-16)>hi-lo;
    const fits=k=>rows?!full(across.slice(0,k))&&!full(across.slice(k)):k>=Math.floor(count*.35)&&k<=Math.ceil(count*.65);
    let split=own;
    for(let d=0;d<=count;d++){const k=[own-d,own+d].find(k=>k>=0&&k<=count&&fits(k));if(k!==undefined){split=k;break}}
    const ease=fresh?1:1-Math.exp(-Math.min(50,now-last)/70),step=Math.min(50,now-last)/120;
    last=now;
    let moving=false,order=0;
    for(const side of [-1,1]){
      const list=side<0?across.slice(0,split):across.slice(split);
      if(!list.length)continue;
      const here=rows?'ax':'ay';
      // Neighbors only trade places once one is clearly past the other.
      list.sort((a,b)=>a[here]-b[here]+(!fresh&&a.side===side&&b.side===side?Math.sign((a.want??0)-(b.want??0))*9:0));
      const before=list.map(n=>n.want);
      spread(list,rows,lo,hi);
      list.forEach((n,i)=>{
        const crossed=n.side!==side||list.some((m,k)=>k!==i&&m.side===side&&(before[k]-before[i])*(k-i)<0);
        if(fresh){n.side=side;n.y=n.want;n.movedAt=0;n.shown=side}
        // A name that changes sides or trades places goes and comes back. It never slides over another.
        else if(crossed)n.movedAt=now;
        n.side=side;
        if(n.movedAt&&now-n.movedAt>AWAY){n.movedAt=0;n.y=n.want;n.shown=side}
        const away=!!n.movedAt;
        if(!away)n.y+=(n.want-n.y)*ease;
        if(away||Math.abs(n.want-n.y)>.2)moving=true;
        // A name and its line are one thing: both take the same strength in the same frame. (Safari can leave
        // the line on screen when a style rule fades it, so it is set here and taken out when it reaches zero.)
        n.alpha=fresh?1:Math.max(0,Math.min(1,n.alpha+(away?-step:step)));
        if(n.alpha<1)moving=true;
        n.text.style.visibility=n.alpha?'':'hidden';n.group.setAttribute('visibility',n.alpha?'inherit':'hidden');
        n.text.style.setProperty('--a',n.alpha.toFixed(2));n.group.setAttribute('opacity',n.alpha.toFixed(2));
        if(fresh){n.text.style.setProperty('--i',order);n.group.style.setProperty('--i',order++)}
        const x=rows?n.y-n.width/2:n.shown<0?edge:w-edge-n.width,y=rows?(n.shown<0?first:end):n.y;
        n.text.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) translateY(-50%)';
        // A short square piece at the name, then straight to the part.
        const from=rows?[n.y,y-n.shown*(n.height/2+1)]:[n.shown<0?x+n.width+6:x-6,y];
        const bend=rows?[from[0],from[1]-n.shown*Math.min(8,Math.max(0,(from[1]-n.ay)*n.shown))]
          :[from[0]-n.shown*Math.min(12,Math.max(0,(from[0]-n.ax)*n.shown)),y];
        const d='M'+[[n.ax,n.ay],bend,from].map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' L');
        for(const path of n.lines)path.setAttribute('d',d);
        n.dot.setAttribute('cx',n.ax.toFixed(1));n.dot.setAttribute('cy',n.ay.toFixed(1));
      });
    }
    fresh=false;
    if(show&&layer.classList.contains('off')){
      layer.offsetWidth;layer.classList.remove('off');
      // Only while they arrive: a moved element would play its entrance again.
      layer.classList.add('arriving');clearTimeout(arriving);arriving=setTimeout(()=>layer.classList.remove('arriving'),700);
    }
    if(moving||hiddenAt)engine.request();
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
  // Horizontal and vertical centre of the home silhouette, in mm from the turning axis, then its fit factor.
  const [photoX,photoY,fit]=(root.dataset.portrait||'0 0 1').split(' ').map(Number);
  // The upright axis the model turns about, assembled or apart, like on a turntable: x and z in mm.
  // A drone turns about the middle of its four motors, not of its outline, which antennas and propellers shift.
  const pivot=(root.dataset.pivot||'0 0').split(' ').map(Number);
  // Turned, moved or zoomed by hand. Only the reset button, or closing the model, clears it: passing
  // through the starting angle does not.
  let handled=false;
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
    return {x:w/2+(photoX-wide/2)*scale,y:h/2+(top-bottom)/2-(up+tall/2)*scale,w:wide*scale,h:tall*scale};
  };
  // How far the exploded model reaches from its center on a full turn, in mm: sideways, and up or down.
  const reach=root.dataset.reach.split(' ').map(Number);
  // The exploded view: as large as it can be with its names around it.
  function plan(w,h){
    const {top,bottom,view}=room(w,h),phone=w<700,rows=phone&&reach[1]<reach[0]*1.3,edge=phone?8:24;
    const beside=rows?8:phone?92:170,above=rows?26:4;
    const high=(h-top-bottom)/2-above,scale=Math.min((w/2-beside)/reach[0],high/reach[1]);
    // The parts leave from where the model sits, at the angle it has. It only sinks or rises as far as it
    // must for the opened model to fit. All in px, up from the middle of the stage.
    const first=track[0],last=track.at(-1),closed=.5*fit*Math.min(w/first[3],h*view/first[4]);
    const spare=Math.max(0,high-reach[1]*scale),rise=Math.cos(start[1]*radians)*(last[1]-first[1])*scale;
    const from=-photoY*closed,to=clamp(from,-spare-rise,spare-rise);
    return {rows,top,bottom,edge,scale,closed,from,to,middle:to+rise};
  }
  // Reserve space for controls using only the viewport and assembly progress.
  // Dragging the part never changes zoom, even if the projected bounds change.
  function framing(view3d){
    const {w,h,progress,path,parts}=view3d;
    lastFrame=view3d;
    track??=cameraTrack(path,parts,start[1]*radians);
    const part=progress/path.steps.length,{top,bottom,scale:open,closed,from,to}=plan(w,h);
    // From the closed size to the open size in even steps, so the pull back never pumps.
    const size=closed*Math.pow(open/closed,part),scale=zoom*size;
    // Turning never changes the height or the size, so the model stays level on its axis like on a turntable.
    const y=track[0][1]+(track.at(-1)[1]-track[0][1])*part;
    const up=from+(to-from)*part+Math.cos(start[1]*radians)*(y-track[0][1])*size;
    return {center:[pivot[0],y,pivot[1]],scale,x:panX*w,y:(bottom-top)/2-panY*h+up*zoom};
  }
  function drawn(){
    // Names arrive as the parts come to rest, and leave before they set off again.
    callouts(target===1&&engine.amount>.93);
    root.classList.toggle('exploding',engine.amount>0);
    root.classList.toggle('zoomed',zoom>1.01);
    root.classList.toggle('panned',!!(panX||panY));
    root.classList.toggle('moved',handled);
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
    callouts=makeCallouts(root,engine,data.labels,(w,h)=>{
      const {rows,scale,top,bottom,edge,middle:up}=plan(w,h),middle=h/2+(top-bottom)/2-up*zoom;
      if(!rows)return {rows,edge:Math.max(edge,w/2-reach[0]*scale*zoom-170),lo:controls.offsetHeight?26:76,hi:h-bottom-4};
      // Tipped toward the eye, a flat model stands taller.
      const tall=reach[1]+Math.max(0,reach[0]-reach[1])*Math.abs(Math.sin(pitch-start[1]*radians));
      const off=tall*scale*zoom+16;
      return {rows,first:Math.max(top-8,middle-off),last:Math.min(h-bottom-2,middle+off),lo:12,hi:w-12};
    });
    // First paint, Reset and the generated fallback use the same camera.
    engine.st.az=yaw/radians;engine.st.el=pitch/radians;
    applyGlass();
    // Explode tapped while the picture was still standing in: play it now, rather than jump to the end.
    if(target&&covered())play();else if(target)engine.toStep(engine.path.steps.length,{instant:true});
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
    visible=entries[entries.length-1].isIntersecting&&!root.closest('[hidden]');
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
    // A model still coasting from a flick stops where it is, so its parts leave from there.
    if(!goal)stopCamera();
    target=1-target;
    explode.setAttribute('aria-pressed',String(!!target));
    surface.setAttribute('aria-pressed',String(!!target));
    if(fallback)showPoster();
    play();
  }
  // While a picture still stands in for the model, the parts wait for it to go. Otherwise they would
  // already be apart when the model shows, and the picture would snap to them.
  const covered=()=>canvas.classList.contains('in-flight')||!!root.querySelector('.held');
  function play(){
    if(!engine)return;
    if(covered())return requestAnimationFrame(play);
    // An engine that isn't awake yet would skip straight to the end.
    visible=true;engine.active(true);
    engine.toStep(target?engine.path.steps.length:0);
    request();
  }
  function changed(){
    handled=true;
    dismissHint();
    request();
  }
  // Camera moves from a button or key glide. A finger on the model takes over at once.
  let stopCamera=()=>{},goal=null;
  function flyTo(next,ms,back=false){
    stopCamera();
    if(!back)handled=true;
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
      if(t===1){goal=null;if(back)handled=false}
      request();
    });
  }
  function takeOver(){stopCamera();goal=null}
  // The starting view, turning back the short way round.
  function homeView(){
    const turn=2*Math.PI,first=start[0]*radians;
    return {yaw:first+Math.round((yaw-first)/turn)*turn,pitch:start[1]*radians,zoom:1,panX:0,panY:0};
  }
  const lookFrom=view=>({yaw,pitch,zoom,panX,panY}=view);
  function home(){
    flyTo(homeView(),Motion.move,true);
    announce('View reset');
  }
  reset.addEventListener('click',home);
  const expand=root.querySelector('.expand-view');
  let returnY=0,trip=null;
  // Full screen: the colored stage grows out of its place in the page while the model, drawn at full
  // size from the first frame, travels from where it was. Closing is the same way back.
  // On a wide screen the project's numbers stand on the stage. A copy fades out over the growing stage and
  // back in over the shrinking one, so they don't blink away and arrive late.
  function numbers(open){
    const real=root._marker?.nextElementSibling;
    if(!real?.matches('.results')||getComputedStyle(real).position!=='absolute'||root.matches('.exploding,.zoomed,.panned'))return;
    let copy=root.querySelector('.numbers-flight');
    if(!copy){
      const at=real.getBoundingClientRect();
      copy=document.createElement('div');copy.className='render-stage numbers-flight';copy.setAttribute('aria-hidden','true');
      copy.style.cssText='position:fixed;margin:0;padding:0;border:0;z-index:3;pointer-events:none;left:'+at.left+'px;top:'+at.top+'px;width:'+at.width+'px;height:'+at.height+'px;opacity:'+(open?1:0);
      copy.append(real.cloneNode(true));copy.firstChild.style.cssText='position:absolute;inset:0;opacity:1;transition:none';
      root.append(copy);
    }
    const now=getComputedStyle(copy).opacity;
    copy.getAnimations().forEach(a=>a.cancel());
    const fade=copy.animate([{opacity:now},{opacity:open?0:1}],{duration:open?150:200,delay:open?0:180,easing:'linear',fill:'both'});
    if(open)fade.finished.then(()=>copy.remove(),()=>{});
  }
  // The part names are set out anew for the other size, so the old set fades as it leaves and the new set
  // fades in as the model arrives.
  let nameFade=null,oldNames=null;
  function names(open,x,y,k,box){
    const layer=root.querySelector('.part-layer');
    if(!layer)return;
    const now=getComputedStyle(layer).opacity;
    nameFade?.cancel();
    nameFade=layer.animate([{opacity:open&&oldNames?0:now},{opacity:open?1:0}],{duration:open?200:120,delay:open?200:0,easing:'linear',fill:'both'});
    const old=oldNames;oldNames=null;
    if(!open||!old)return;
    old.style.cssText='position:absolute;right:auto;bottom:auto;left:0;top:0;width:'+inlineRoom.w+'px;height:'+inlineRoom.h+'px;transform-origin:0 0;pointer-events:none';
    root.append(old);
    old.animate([{transform:'translate('+(box.left+1)+'px,'+(box.top+1)+'px)'},{transform:'translate('+(box.left+1-x)/k+'px,'+(box.top+1-y)/k+'px) scale('+1/k+')'}],{duration:460,easing:Motion.SLIDE,fill:'both'});
    old.animate([{opacity:1},{opacity:0}],{duration:140,easing:'linear',fill:'both'}).finished.then(()=>old.remove(),()=>old.remove());
  }
  function voyage(open,done){
    const from=trip;
    const read=el=>{const s=getComputedStyle(el);return {transform:s.transform,...(el===from?.stage?{borderRadius:s.borderRadius}:{})}};
    const now=from&&new Map(from.list.map(([el])=>[el,read(el)]));
    from?.list.forEach(([,a])=>a.cancel());
    const box=root._marker.getBoundingClientRect(),W=root.clientWidth,H=root.clientHeight;
    const still=Motion.off('view')||!engine||!lastFrame||!inlineRoom||Math.abs(box.width-2-inlineRoom.w)>1||Math.abs(box.height-2-inlineRoom.h)>1;
    if(still){oldNames=null;if(!open){takeOver();lookFrom(homeView());handled=false}finishTrip();return done()}
    // Coming back, the model turns to its starting view on the way, so the page is as it was left.
    const now3d={yaw,pitch,zoom,panX,panY};
    if(!open)lookFrom(homeView());
    const small=framing({...lastFrame,w:inlineRoom.w,h:inlineRoom.h}),large=framing({...lastFrame,w:canvas.clientWidth,h:canvas.clientHeight});
    if(!open){lookFrom(now3d);flyTo(homeView(),380,true)}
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
    numbers(open);names(open,x,y,k,box);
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
  // Come apart without being asked, once the page has settled. See directions.js.
  root.comeApart=()=>{if(engine&&!target&&!Motion.still.matches)toggle()};
  // Back to how it was first shown, for the next visit.
  root.rest=()=>{
    takeOver();yaw=start[0]*radians;pitch=start[1]*radians;zoom=1;panX=panY=0;target=0;handled=false;
    for(const b of [explode,surface])b.setAttribute('aria-pressed','false');
    engine?.toStep(0,{instant:true});
    root.classList.remove('exploding','moved','zoomed','panned');
  };
  function setExpanded(open){
    expand.setAttribute('aria-label',open?'Close expanded view':'Expand view');
    expand.setAttribute('aria-expanded',String(open));
    if(!open)return voyage(false,collapse);
    if(root._marker)return voyage(true,()=>{});
    returnY=window.scrollY;
    document.documentElement.style.overflowAnchor='none';
    const at=root.getBoundingClientRect();
    oldNames=root.querySelector('.part-layer:not([hidden],.off)')?.cloneNode(true);oldNames?.classList.remove('arriving');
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
    takeOver();lookFrom(homeView());handled=false;
    Motion.lock(false);
    root.classList.remove('expanded');
    document.documentElement.classList.remove('viewing');
    for(const child of document.querySelectorAll('[data-orbit-inert]')){
      child.inert=false;delete child.dataset.orbitInert;
    }
    root.removeAttribute('role');
    root.removeAttribute('aria-modal');
    root.removeAttribute('aria-label');
    const copy=root.querySelector('.numbers-flight'),real=root._marker.nextElementSibling;
    if(copy){real.style.transition='none';requestAnimationFrame(()=>requestAnimationFrame(()=>{real.style.transition=''}));copy.remove()}
    root._marker.replaceWith(root);
    root._marker=null;inlineRoom=null;
    root.style.removeProperty('--tint');root.style.removeProperty('--soft');
    // Restore layout and scroll together, before the next frame is painted.
    window.scrollTo({top:returnY,behavior:'instant'});
    document.documentElement.style.overflowAnchor='';
    expand.focus({preventScroll:true});
    redraw();
    if(nameFade){
      const layer=root.querySelector('.part-layer');nameFade.cancel();nameFade=null;
      layer?.animate([{opacity:0},{opacity:1}],{duration:200,delay:60,easing:'linear',fill:'backwards'});
    }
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
