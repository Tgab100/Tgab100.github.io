// One compressed display mesh per assembly. Classic script loading also works in local file previews.
(() => {
'use strict';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = x => x * x * (3 - 2 * x);
const radians = Math.PI / 180;

async function loadMesh(src) {
  const script = document.createElement('script');
  script.src = src;
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  }).finally(() => script.remove());
  const bytes = atob(script.mesh);
  const packed = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) packed[i] = bytes.charCodeAt(i);
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(stream).arrayBuffer();
  const [nv, ni, count, nh] = new Uint32Array(data, 0, 4);
  const colors = new Float32Array(data, 16, count * 4);
  const lengths = new Uint32Array(data, 16 + 16 * count, count);
  const hull = new Int16Array(data, 16 + 20 * count, nh * 3);
  // Byte planes are stored together for compression. The index buffer uses signed deltas.
  let offset = hull.byteOffset + hull.byteLength;
  function unpack(n, stride) {
    const input = new Uint8Array(data, offset, n * stride);
    const output = new Uint8Array(input.length);
    for (let k = 0; k < stride; k++) {
      for (let i = 0; i < n; i++) output[i * stride + k] = input[k * n + i];
    }
    offset += input.length;
    return output;
  }
  const indices = new Uint32Array(unpack(ni, 4).buffer);
  for (let i = 1; i < ni; i++) indices[i] += indices[i - 1];
  const vertices = unpack(nv, 10);
  const poses = [new Float32Array(count * 4)];
  const steps = script.steps.map(([axis, moves, fitted, clearance]) => {
    const start = poses[poses.length - 1], end = start.slice();
    for (const id in moves) end[id * 4 + axis] += moves[id];
    poses.push(end);
    return {axis, moves, fitted, clearance};
  });
  return {vertices, indices, colors, lengths, hull, poses, steps, count};
}

const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in float part;
uniform mat3 rotation;
uniform vec4 camera;
uniform highp sampler2D parts;
out vec3 N;
flat out vec4 paint;
flat out float fade;
flat out float glass;
void main(){
  vec4 shift=texelFetch(parts,ivec2(int(part),0),0);
  paint=texelFetch(parts,ivec2(int(part),1),0);
  vec3 p=rotation*(point*.01+shift.xyz);
  gl_Position=vec4((p.xy-camera.xy)*camera.zw,-p.z/1000.,1.);
  N=rotation*normal;
  fade=max(shift.w,0.);
  glass=step(1.5,shift.w);
  fade-=glass*2.;
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 N;
flat in vec4 paint;
flat in float fade;
flat in float glass;
uniform bool shellPass;
out vec4 pixel;
float light(vec3 n,vec3 l){return max(0.,dot(n,normalize(l)));}
void main(){
  if(shellPass!=(glass>.5)) discard;
  if(fade>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<fade) discard;
  vec3 n=normalize(N);
  if(n.z<0.)n=-n;
  vec3 r=reflect(vec3(0,0,-1),n);
  float edge=pow(1.-clamp(n.z,0.,1.),3.);
  vec3 color=paint.rgb*(.33+.72*light(n,vec3(-.68,.85,.56))+.42*light(n,vec3(1,.35,.12))+.1*n.y);
  vec3 spec=vec3(.97,.98,1.)*pow(light(r,vec3(-.8,.91,-.12)),9.)
    +vec3(.53,.78,1.)*pow(light(r,vec3(.85,.23,-.28)),16.)
    +vec3(1.,.83,.65)*pow(light(r,vec3(-.66,-.5,-.34)),24.)
    +vec3(.55,.72,.9)*pow(light(r,vec3(0,1,.45)),6.);
  color+=spec*(.09+paint.w*.4+edge*.38);
  color+=vec3(.54,.76,1.)*edge*(.28+.42*paint.w);
  color+=vec3(.48,.66,.92)*pow(light(n,vec3(.44,.72,-.29)),3.)*.68;
  vec3 high=max(vec3(0),color-.77);
  pixel=vec4(min(color,vec3(.77))+high/(1.+high*4.35),shellPass ? .24+edge*.36 : 1.);
}`;

// Measure the full yaw sweep at the starting elevation once in model space.
// The live rotation only changes the viewing matrix, never the scale.
function cameraTrack({lengths,hull,poses}, homePitch) {
  const sin=Math.sin(homePitch), cos=Math.cos(homePitch);
  const centers=poses.map(pose=>{
    let p=0;
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<lengths.length;i++){
      const end=p+3*lengths[i];
      while(p<end){
        for(let j=0;j<3;j++){
          const value=hull[p++]*.01+pose[4*i+j];
          if(value<min[j])min[j]=value;
          if(value>max[j])max[j]=value;
        }
      }
    }
    return min.map((v,j)=>(v+max[j])/2);
  });
  const last=centers.length-1;
  const track=poses.map((pose,i)=>{
    const center=centers[i].map((x,j)=>i===0 || i===last ? x :
      (centers[i-1][j]+2*x+centers[i+1][j])/4);
    let p=0,width=0,height=0;
    for(let part=0;part<lengths.length;part++){
      const end=p+3*lengths[part];
      const dx=pose[4*part]-center[0],dy=pose[4*part+1]-center[1],dz=pose[4*part+2]-center[2];
      while(p<end){
        const x=hull[p++]*.01+dx,y=hull[p++]*.01+dy,z=hull[p++]*.01+dz;
        const reach=Math.hypot(x,z);
        width=Math.max(width,reach);
        height=Math.max(height,Math.abs(y)*cos+reach*sin);
      }
    }
    return [...center,width*1.04,height*1.08];
  });
  // Keep the pullback monotonic, and anticipate large moves.
  for(const axis of [3,4]){
    for(let i=1;i<=last;i++)track[i][axis]=Math.max(track[i][axis],track[i-1][axis]);
    for(let i=last-1;i>0;i--)track[i][axis]=Math.max(track[i][axis],track[i+1][axis]*.88);
  }
  return track;
}

function renderer(gl, mesh, homePitch) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const pass=gl.getUniformLocation(program,'shellPass');
  const camera=gl.getUniformLocation(program,'camera');
  const rotation=gl.getUniformLocation(program,'rotation');
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
  gl.vertexAttribPointer(0,3,gl.SHORT,false,10,0);
  gl.vertexAttribPointer(1,3,gl.BYTE,true,10,6);
  gl.vertexAttribPointer(2,1,gl.UNSIGNED_BYTE,false,10,9);
  for (let i=0;i<3;i++) gl.enableVertexAttribArray(i);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,mesh.count,2);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,1,mesh.count,1,gl.RGBA,gl.FLOAT,mesh.colors);
  gl.enable(gl.DEPTH_TEST);
  const track=cameraTrack(mesh,homePitch);
  let oldKey='',rot;
  return (progress,yaw,pitch,zoom,transparent,panX,panY,dockSpace) => {
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const key=[yaw,pitch,w,h].join('/');
    if(key!==oldKey){
      oldKey=key;
      const s=Math.sin(yaw),c=Math.cos(yaw),a=Math.sin(pitch),b=Math.cos(pitch);
      rot=[c,-s*a,s*b, 0,b,a, -s,-c*a,c*b];
      gl.uniformMatrix3fv(rotation,false,rot);
      gl.viewport(0,0,w,h);
    }
    const pos=progress*mesh.steps.length;
    const i=Math.min(Math.floor(pos),mesh.steps.length-1);
    const f=pos-i,t=ease(f);
    const {axis,moves,fitted,clearance}=mesh.steps[i];
    const pose=mesh.poses[i].slice();
    for(const id in moves) pose[id*4+axis]+=moves[id]*t;
    // Briefly dissolve captured fittings across their seat, then translate in free space.
    for(const id of fitted){
      const j=id*4+axis;
      const travel=f<.16 ? 0 : clearance+(1-clearance)*ease(Math.max(0,(f-.32)/.68));
      pose[j]=mesh.poses[i][j]+moves[id]*travel;
      pose[id*4+3]=Math.max(0,1-Math.abs(f-.16)/.16);
    }
    if(transparent)for(const id of transparent)pose[id*4+3]+=2;
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,mesh.count,1,gl.RGBA,gl.FLOAT,pose);
    const [x,y,z,halfWidth,halfHeight]=track[i].map((v,j)=>v+(track[i+1][j]-v)*t);
    // Reserve space for controls using only the viewport and assembly progress.
    // Dragging the part never changes zoom, even if the projected bounds change.
    const width=gl.canvas.clientWidth,height=gl.canvas.clientHeight;
    const compact=width<=940 || height<410;
    const top=dockSpace ? 30 : compact ? 53 : 20;
    const bottom=dockSpace || (compact ? 33 : 42);
    const view=Math.max(.52,1-(top+bottom)/height);
    const offset=(top-bottom)/height;
    const scale=zoom*Math.min(w/halfWidth,h*view/halfHeight);
    gl.uniform4f(camera,rot[0]*x+rot[3]*y+rot[6]*z-2*panX*w/scale,rot[1]*x+rot[4]*y+rot[7]*z+(offset+2*panY)*h/scale,scale/w,scale/h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const paint=()=>gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_INT,0);
    gl.uniform1i(pass,0);
    paint();
    if(transparent){
      // Depth prepass keeps nested shell faces from darkening the interior.
      gl.uniform1i(pass,1);
      gl.colorMask(false,false,false,false);
      paint();
      gl.colorMask(true,true,true,true);
      gl.depthFunc(gl.EQUAL);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      paint();
      gl.disable(gl.BLEND);
      gl.depthFunc(gl.LESS);
    }
    if(progress!==1)return null;
    return (id,point)=>{
      const dx=point[0]+pose[id*4]-x,dy=point[1]+pose[id*4+1]-y,dz=point[2]+pose[id*4+2]-z;
      return [
        width*.5*(1+2*panX+(rot[0]*dx+rot[3]*dy+rot[6]*dz)*scale/w),
        height*.5*(1+offset+2*panY-(rot[1]*dx+rot[4]*dy+rot[7]*dz)*scale/h)
      ];
    };
  };
}

// Each name has a fixed 3D offset from its attachment point in millimeters.
// The optional last vector selects a specific anchor instead of the part center.
const assemblies={
  finXa:{parts:[
    [123,'Auline 4S',[159,39,-56]],
    [125,'Battery strap',[-189,2,78],[0,70,-4]],
    [126,'Power lead',[25,14,-177]],
    [1,'Top plate',[-182,67,120]],
    [95,'Propeller',[-54,-160,-105]],
    [94,'Motor',[-72,-235,113]],
    [109,'Flight controller',[-212,-25,121]],
    [0,'Baseplate',[187,-47,176]],
    [103,'Camera',[-195,-166,-41]],
  ]},
  skyXa:{shell:[3, 9, 115, 116, 117],parts:[
    [115,'Auline 4S',[-274,-76,-19]],
    [117,'Battery strap',[25,-55,292],[0,80,0]],
    [118,'Power lead',[299,46,46]],
    [3,'Top shell',[51,-88,376]],
    [77,'Propeller',[20,-2,226]],
    [65,'Motor',[-61,-199,188]],
    [53,'Flight controller',[-50,78,-309]],
    [7,'Rear arm',[35,-212,-52]],
    [55,'Camera',[-97,-56,-101]],
  ]},
  falXa:{mobileCenter:.078,shell:[3, 4, 5, 0],parts:[
    [5,'Lid',[-41,23,241]],
    [15,'6S battery',[-44,81,-283]],
    [10,'Power lead',[5,5,199],[-4,24,121]],
    [82,'Propeller',[-37,29,187]],
    [8,'Motor',[-75,-147,263]],
    [12,'Camera',[-247,-218,104]],
    [9,'Flight controller',[9,-216,103]],
    [0,'Lower housing',[88,-83,-283]],
    [3,'Side housing',[-35,80,-282]],
  ]},
  potXa:{parts:[
    [1,'Enclosure',[-61,79,-132],[76,136,64]],
    [12,'Control board',[-129,122,-15]],
    [3,'Access cover',[-197,19,-89]],
    [4,'Electronics box',[-71,-33,131]],
    [8,'Load cell',[185,20,5]],
    [2,'Drain plate',[-20,-70,-133],[55,49,6]],
    [0,'Water basin',[-58,-11,223],[52,21,80]],
  ]},
};
function makeCallouts(root,mesh,parts){
  const layer=document.createElement('div');
  layer.className='part-layer';
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('aria-hidden','true');
  layer.append(svg);
  const annotations=parts.map(([id,name,offset,anchor])=>{
    const text=document.createElement('span');
    text.textContent=name;
    layer.append(text);
    const line=document.createElementNS(ns,'path');
    svg.append(line);
    if(!anchor){
      // Bounds from the same hull vertices used to frame the animation.
      let start=0;
      for(let j=0;j<id;j++)start+=3*mesh.lengths[j];
      anchor=[0,1,2].map(k=>{
        let min=Infinity,max=-Infinity;
        for(let j=start+k;j<start+3*mesh.lengths[id];j+=3){
          min=Math.min(min,mesh.hull[j]);max=Math.max(max,mesh.hull[j]);
        }
        return (min+max)*.005;
      });
    }
    const point=anchor.map((v,k)=>v+offset[k]);
    return {id,anchor,point,text,line};
  });
  layer.hidden=true;
  root.append(layer);
  return function(project,w,h){
    layer.hidden=!project;
    if(!project)return;
    // Measure before writing transforms so a render only needs one layout pass.
    const widths=annotations.map(a=>a.text.offsetWidth);
    // Project both ends through the same camera and part transform. The text
    // stays upright, centered at the projected point, with no screen-space layout.
    for(const [i,{id,anchor,point,text,line}] of annotations.entries()){
      const [ax,ay]=project(id,anchor);
      const [x,y]=project(id,point);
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
  let progress=0, target=0, frame=0, last=0, duration=0;
  let draw, mesh, gl, loading=false, visible=false, fallback=false;
  const pointers=new Map();
  let gesture,callouts;
  const config=assemblies[root.id];
  const effects=document.createElement('div');
  effects.className='effects';
  const icon=(shape,size=21)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+shape+'</svg>';
  effects.innerHTML='<button type="button" class="explode">Explode</button>'+
    (config.shell?'<button type="button" class="glass" aria-label="Transparent shell" title="Transparent shell" aria-pressed="false">'+
      icon('<path d="M11 2.5q1-.6 2 0l7 4q1 .6 1 1.7v7.6q0 1.1-1 1.7l-7 4q-1 .6-2 0l-7-4q-1-.6-1-1.7V8.2q0-1.1 1-1.7Z"/>'+
        '<path d="M3.3 7 12 12l8.7-5M12 12v10"/>'+
        '<path d="M3.3 17 12 12l8.7 5M12 2v10" stroke-width="1.4" stroke-dasharray="1.5 2.6" opacity=".86"/>',22)+
      '<span>Transparent</span></button>':'')+
    '<button type="button" class="labels" aria-label="Labels" title="Labels" aria-pressed="false" hidden>'+
      icon('<path d="M3 3h9l9 9-9 9-9-9Z"/><circle cx="8" cy="8" r="1"/>')+'<span>Labels</span></button>';
  const explode=effects.querySelector('.explode');
  const glass=effects.querySelector('.glass');
  const labels=effects.querySelector('.labels');
  const enabled=b=>b?.getAttribute('aria-pressed')==='true';
  for(const b of effects.querySelectorAll('[aria-pressed]'))b.addEventListener('click',()=>{
    b.setAttribute('aria-pressed',!enabled(b));
    if(b===labels)announce(enabled(labels)?'Labels on':'Labels off');
    request();
  });
  explode.onclick=toggle;

  const tools=root.querySelector('.orbit-tools');
  const help=document.createElement('button');
  help.type='button';
  help.className='gesture-help';
  help.innerHTML=icon('<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4 2.8q-1 .4-1 1.7M12 17h.01"/>')+'<span>?</span>';
  help.title='Viewer controls';
  help.setAttribute('aria-label',help.title);
  help.setAttribute('aria-expanded','false');
  tools.prepend(reset);
  tools.append(help);
  const guide=document.createElement('div');
  guide.className='view-guide';
  guide.id=root.id+'-guide';
  guide.hidden=true;
  help.setAttribute('aria-controls',guide.id);
  const hint=document.createElement('span');
  hint.className='drag-hint';
  hint.setAttribute('aria-hidden','true');
  const controls=document.createElement('div');
  controls.className='orbit-controls';
  controls.append(tools,effects);
  const status=document.createElement('span');
  status.className='dock-status';
  status.setAttribute('role','status');
  root.append(controls,guide,hint,status);
  let statusTimer;
  function announce(message){
    if(!controls.offsetHeight)return;
    clearTimeout(statusTimer);
    status.textContent=message;
    statusTimer=setTimeout(()=>status.textContent='',1200);
  }
  function showGuide(show){
    guide.hidden=!show;
    help.setAttribute('aria-expanded',show);
  }
  help.onclick=()=>showGuide(guide.hidden);
  function dismissHint(){root.classList.add('interacted')}
  root.addEventListener('pointerdown',dismissHint,{once:true});
  root.addEventListener('click',dismissHint,{once:true});
  document.addEventListener('pointerdown',e=>{
    if(!guide.hidden&&!help.contains(e.target)&&!guide.contains(e.target))showGuide(false);
  });
  root.addEventListener('focusout',e=>{
    if(!guide.hidden&&!help.contains(e.relatedTarget)&&!guide.contains(e.relatedTarget))showGuide(false);
  });
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!guide.hidden){
      showGuide(false);e.stopPropagation();help.focus({preventScroll:true});
    }
  });


  // Pan is stored as fractions of the viewport so expansion and resize keep the framing.
  let panX=0,panY=0;
  function translate(x,y){
    panX=clamp(x,-.46,.46);
    panY=clamp(y,-.44,.44);
  }

  function request(){
    if(visible && draw && !frame) frame=requestAnimationFrame(render);
  }
  function render(time){
    frame=0;
    if(!visible || !draw)return;
    const ratio=Math.min(devicePixelRatio || 1,2,1600/Math.max(1,root.clientWidth));
    const w=Math.round(root.clientWidth*ratio),h=Math.round(root.clientHeight*ratio);
    if(!w || !h)return;
    if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h}
    if(progress!==target){
      const delta=Math.min(last ? time-last : 16,60)/duration;
      progress=reduced.matches ? target : progress+clamp(target-progress,-delta,delta);
      last=time;
    }
    // On mobile, frame the model above the dock, including the safe area.
    const labelMargin=root.clientWidth>root.clientHeight ? 24 : 12;
    const dockSpace=controls.offsetHeight ? root.clientHeight-controls.offsetTop+labelMargin : 0;
    // Center the assembled silhouette in the initial mobile view.
    const center=dockSpace && config.mobileCenter ?
      config.mobileCenter*(1-progress)*Math.max(0,Math.cos(yaw-start[0]*radians))**8 : 0;
    const project=draw(progress,yaw,pitch,zoom,enabled(glass)?config.shell:null,panX-center,panY,dockSpace);
    labels.hidden=progress!==1;
    callouts(enabled(labels)?project:null,root.clientWidth,root.clientHeight);
    root.classList.toggle('exploding',progress>0);
    root.classList.toggle('zoomed',zoom>1.01);
    root.classList.toggle('panned',!!(panX||panY));
    root.classList.add('ready');
    if(progress!==target)request();
    else last=0;
  }
  function showPoster(){
    root.classList.toggle('exploding',!!target);
    root.classList.remove('ready');
    if(callouts)callouts(null);
    poster.src=target ? root.dataset.open : root.dataset.closed;
  }
  async function init(){
    if(loading || draw || fallback)return;
    loading=true;
    try{
      if(!window.DecompressionStream)throw Error('Compression API unavailable');
      gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
      if(!gl)throw Error('WebGL 2 unavailable');
      mesh=await loadMesh(root.dataset.mesh);
      callouts=makeCallouts(root,mesh,config.parts);
      draw=renderer(gl,mesh,start[1]*radians);
      duration=mesh.steps.length*205;
      surface.setAttribute('aria-describedby',guide.id);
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
  const observer=new IntersectionObserver(entries=>{
    // A deep link can reveal and scroll to a hidden panel in one frame.
    visible=entries[entries.length-1].isIntersecting;
    if(visible){init();request()}
    else last=0;
  },{rootMargin:'200px'});
  observer.observe(root);
  new ResizeObserver(request).observe(root);
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    draw=null;
    showPoster();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    if(mesh){draw=renderer(gl,mesh,start[1]*radians);request()}
  });
  function toggle(){
    target=1-target;
    explode.textContent=target?'Assemble':'Explode';
    showGuide(false);
    surface.setAttribute('aria-pressed',String(!!target));
    if(fallback)showPoster();
    request();
  }
  function changed(){
    dismissHint();
    request();
  }
  function home(){
    translate(0,0);showGuide(false);
    yaw=start[0]*radians; pitch=start[1]*radians; zoom=1;
    announce('View reset');
    request();
  }
  reset.addEventListener('click',home);
  const expand=root.querySelector('.expand-view');
  let returnY=0;
  function setExpanded(open){
    if(open){
      returnY=window.scrollY;
      document.documentElement.style.overflowAnchor='none';
    }
    root.classList.toggle('expanded',open);
    document.documentElement.classList.toggle('viewing',open);
    expand.setAttribute('aria-label',open?'Close expanded view':'Expand view');
    expand.setAttribute('aria-expanded',String(open));
    if(open) {
      const marker=document.createElement('div');
      marker.className='orbit placeholder';
      root.before(marker);
      root._marker=marker;
      root.setAttribute('role','dialog');
      root.setAttribute('aria-modal','true');
      root.setAttribute('aria-label','3D assembly');
      document.body.append(root);
      for(const child of document.body.children){
        if(child!==root && !child.inert){child.inert=true;child.dataset.orbitInert=''}
      }
      surface.focus({preventScroll:true});
    }else{
      for(const child of document.querySelectorAll('[data-orbit-inert]')){
        child.inert=false;delete child.dataset.orbitInert;
      }
      root.removeAttribute('role');
      root.removeAttribute('aria-modal');
      root.removeAttribute('aria-label');
      root._marker.replaceWith(root);
      // Restore layout and scroll together, before the next frame is painted.
      window.scrollTo({top:returnY,behavior:'instant'});
      document.documentElement.style.overflowAnchor='';
      if(!reduced.matches)root.animate([{opacity:.65},{opacity:1}],{duration:175,easing:'ease-out'});
      expand.focus({preventScroll:true});
    }
    request();
  }
  expand.addEventListener('click',()=>setExpanded(!root.classList.contains('expanded')));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && root.classList.contains('expanded')){e.preventDefault();setExpanded(false)}
  });
  root.addEventListener('wheel',event=>{
    if(!event.ctrlKey || fallback || !event.cancelable)return;
    event.preventDefault();
    const amount=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?root.clientHeight:1);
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
  }
  surface.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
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
      pitch=clamp(gesture.pitch+y*speed,-Math.PI/2,Math.PI/2);
    }
    changed();
  });
  function end(e){
    if(!pointers.delete(e.pointerId))return;
    if(pointers.size===1){
      begin(true,e.ctrlKey);
    }else if(!gesture.drag&&e.type==='pointerup'&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<=9){
      toggle();
    }
  }

  for(const event of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(event,end);
  // Assistive technologies and native keyboard activation generate clicks without a pointer.
  surface.addEventListener('click',e=>{if(!e.detail)toggle()});
  surface.addEventListener('keydown',e=>{
    if(fallback)return;
    if(e.ctrlKey && e.key.startsWith('Arrow')){
      e.preventDefault();
      translate(panX+((e.key==='ArrowRight')-(e.key==='ArrowLeft'))*.05,
                panY+((e.key==='ArrowDown')-(e.key==='ArrowUp'))*.05);
      changed();return;
    }
    switch(e.key){
      case 'ArrowLeft': yaw+=.16; break;
      case 'ArrowRight': yaw-=.16; break;
      case 'ArrowUp': pitch=Math.max(-Math.PI/2,pitch-.16); break;
      case 'ArrowDown': pitch=Math.min(Math.PI/2,pitch+.16); break;
      case '+': case '=': zoom=Math.min(3,zoom*1.15); break;
      case '-': zoom=Math.max(.5,zoom/1.15); break;
      case 'Home': e.preventDefault(); home(); return;
      default:return;
    }
    e.preventDefault();changed();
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
  const instructions=touch
    ? '<div><b>Tap the model</b> to explode or reassemble.</div>'+
      '<div><b>Rotate</b> by dragging with one finger.</div>'+
      '<div><b>Pan</b> by dragging with two fingers.</div>'+
      '<div><b>Zoom</b> by pinching or spreading two fingers.</div>'
    : '<div><b>Click the model</b> to explode or reassemble.</div>'+
      '<div><b>Rotate</b> by dragging or using the arrow keys.</div>'+
      '<div><b>Pan</b> with Ctrl + drag or Ctrl + arrows.</div>'+
      '<div><b>Zoom</b> with Ctrl + scroll or the − / + keys.</div>'+
      '<div><b>Reset</b> with the Home key.</div>';
  for(const guide of document.querySelectorAll('.view-guide')){
    const shell=guide.parentElement.querySelector('.glass') ?
      '<div>Use the <b>X-ray cube</b> to see through the shell.</div>' : '';
    guide.innerHTML='<strong>Viewer controls</strong>'+instructions+
      '<div class="dock-guide">'+shell+'<div>The <b>tag</b> shows part labels in the exploded view.</div></div>';
  }
  for(const hint of document.querySelectorAll('.drag-hint')){
    hint.textContent=touch?'Drag with one finger to rotate':'Drag to rotate';
  }
}
updateControls(coarse.matches);
coarse.addEventListener('change',e=>updateControls(e.matches));
document.addEventListener('pointerdown',e=>{
  if(e.pointerType)updateControls(e.pointerType!=='mouse');
},true);
})();
