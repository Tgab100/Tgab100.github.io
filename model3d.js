// Shared 3D engine for the Project Viewer and the portfolio. Edit it here only.
// The showcase publisher copies this file to the portfolio unchanged.
(()=>{
'use strict';
const VERTEX = `#version 300 es

precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in float layer;
layout(location=3) in mat4 model;
layout(location=7) in vec4 travel;
layout(location=8) in vec4 color;
layout(location=9) in vec4 props;
uniform mat3 camera;
uniform vec3 facePalette[64];
uniform vec2 scale;
uniform vec2 pan;
uniform vec3 center;
uniform float amount, depth;
out vec3 N,point;
flat out vec4 rgba;
flat out vec4 material;
void main(){
  vec3 local=pos*(1./128.);
  point=(model*vec4(local,1.)).xyz+travel.xyz*amount;
  vec3 p=camera*(point-center);
  gl_Position=vec4(p.xy*scale+pan,-p.z*depth,1.);
  // Correct only outward normals on the measured cylindrical wall. The opening
  // returns, top and bottom edges keep their separate surface normals.
  vec3 shadeNormal=normal;
  if(props.w>0.){
    float r=length(local.xz);
    if(abs(r-props.w)<.006 && dot(normal.xz,local.xz)>.95*r)
      shadeNormal=vec3(local.x,0.,local.z)/r;
  }
  N=camera*mat3(model)*shadeNormal;
  rgba=color;
  if(layer>3.5) rgba.rgb=facePalette[clamp(int(layer+.5)-4,0,63)];
  else if(layer>.5) rgba.rgb=layer>2.5?vec3(.17,.20,.21):layer>1.5?vec3(.67,.7,.72):vec3(.12,.16,.15);
  material=vec4(props.xyz,travel.w);
}`;
const FRAGMENT = `#version 300 es

precision highp float;
in vec3 N,point;
flat in vec4 rgba;
flat in vec4 material;
uniform vec4 plane;
uniform bool picking;
uniform vec3 translucentTint;
out vec4 frag;
void main(){
 float side=dot(plane.xyz,point)-plane.w;
 if(side>0.)discard;
 if(picking){
   int k=int(material.w);
   frag=vec4(float(k&255),float((k>>8)&255),float((k>>16)&255),255.)/255.;
   return;
 }
 vec3 n=normalize(N);
 if(!gl_FrontFacing)n=-n;
 vec3 base=rgba.rgb;
 float met=material.x;
 float light=max(0.,dot(n,vec3(-.51,.73,.45)));
 float hi=max(0.,dot(n,vec3(-.48,.33,.813)));
 float edge=1.-clamp(n.z,0.,1.);
 float rim=pow(edge,3.);
 float sky=clamp(.56+.29*n.y+.19*n.z,0.,1.);
 float spec=pow(hi,12.)*.105+pow(max(0.,dot(n,vec3(.78,.32,.536))),18.)*.12;
 vec3 c=base*(.54+.54*light+.24*sky)+vec3(.945,.975,1.)*(spec*(.74+.76*met)+.081*sky+.13*rim);
 c+=met*(.10*sin((n.y-.18)*9.)+.07*cos(n.x*10.));
 if(rgba.a<.99)c=mix(c,translucentTint,.10+.43*rim)*.89;
 if(!gl_FrontFacing)c*=.66;
 if(material.z>.5)c=mix(c,vec3(.22,.74,.63)*(.7+.45*light),.63);
 if(side>-.8)c=vec3(.06,.6,.50);
 frag=vec4(c,rgba.a<.99?rgba.a+(.9-rgba.a)*rim*.58:rgba.a);
}`;
// A marked exterior can have any shape. Only use radial lighting when a
// coaxial circle spans every sector at both ends of the mesh. Positions are
// packed in 1/128 mm units, so rounding can move a radius by up to 0.00553 mm.
function shellRadius(p,level,buffer){
  if(p.exterior!==true||Math.abs(p.span[0]-p.span[2])>.01)return 0;
  const radius=p.span[0]/2,half=p.span[1]/2,mid=p.center[1]-p.matrix[13];
  const [start,end]=level,words=new Int16Array(buffer,start,Math.floor((end-start)/2));
  const rings=[0,0];
  for(let k=0;k+4<words.length;k+=5){
    const y=words[k+1]/128-mid;
    if(Math.abs(Math.abs(y)-half)>.006)continue;
    const x=words[k]/128,z=words[k+2]/128;
    if(Math.abs(Math.hypot(x,z)-radius)>.006)continue;
    const sector=Math.floor(Math.atan2(z,x)*16/Math.PI);
    rings[y>0?1:0]|=1<<(sector&31);
  }
  return rings[0]===-1&&rings[1]===-1?radius:0;
}
// Time from assembled to fully apart, and back, on both sites (Taylor, 2026-12-22).
const EXPLODE_MS=2000;
// Options let each site keep its own controls and framing around the same renderer.
//   onFirstFrame()          after the first drawn frame
//   section(view,w,h)       section handle, returns four projected corners
//   shadow                  element for the contact shadow, or null for none
//   controls:false          the host handles pointers and the wheel
//   frame(view info)        returns {center,scale,x,y} to replace the default framing
//   fade                    opacity of a faded part
//   pixelRatio(w,h)         drawing buffer density
//   onRender(engine)        after every frame
function createEngine(canvas,data,buffer,notify,onPick,options={}){
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,depth:true,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl)throw Error('3D requires WebGL 2. Open the viewer in a WebGL-enabled browser.');
  const pr=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]]){
    const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(pr,s);gl.deleteShader(s);
  }
  gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const uni={};for(let i=0;i<gl.getProgramParameter(pr,gl.ACTIVE_UNIFORMS);i++){
    const k=gl.getActiveUniform(pr,i).name;uni[k]=gl.getUniformLocation(pr,k);
  }

  // Layer 0 uses the item finish. 1–3 preserve legacy meshes. 4–67 map actual face swatches.
  const palette=data.facePalette||[];
  if(palette.length>64)throw Error('Palette exceeds 64 face colors');
  if(palette.length)gl.uniform3fv(uni['facePalette[0]'],new Float32Array(palette.flat()));
  gl.uniform3fv(uni.translucentTint,new Float32Array(data.translucentTint||[.59,.80,.87]));
  const sheetProgram=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,`#version 300 es
precision highp float;
uniform vec3 corners[4];
out vec2 uv;
void main(){
  int i=gl_VertexID;
  uv=vec2(i&1,i>>1);
  gl_Position=vec4(corners[i],1.);
}`],[gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;
in vec2 uv;
uniform float px;
uniform float wash;
out vec4 frag;
void main(){
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  vec2 d=min(uv,1.-uv)/max(sqrt(dx*dx+dy*dy)*px,vec2(.000001));
  float edge=min(d.x,d.y);
  float frame=1.-smoothstep(.95,1.65,edge);
  float glint=1.-smoothstep(1.7,2.45,edge);
  vec4 fill=vec4(.055,.69,.585,wash);
  vec4 c=mix(fill,vec4(.96,1.,.99,.67),glint);
  frag=mix(c,vec4(.00,.45,.38,.94),frame);
}`]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(sheetProgram,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(sheetProgram);
  if(!gl.getProgramParameter(sheetProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(sheetProgram));
  const sheetPosition=gl.getUniformLocation(sheetProgram,'corners[0]'),sheetPixel=gl.getUniformLocation(sheetProgram,'px'),sheetTint=gl.getUniformLocation(sheetProgram,'wash');
  const parts=data.components,models=data.levels;
  const path=makePath(data);
  path.pose(1);
  // Upload only the vertices and indices used by each unique mesh. Repetitions reuse its buffers.
  const groups=Array.from({length:models.length},(_,id)=>({id,instances:[]}));
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
  const loEx=lo.slice(),hiEx=hi.slice();
  for(const [i,p] of parts.entries()){
    p.key=i+1;p.hidden=false;p.fade=false;groups[p.mesh].instances.push(p);
    p.shellRadius=shellRadius(p,models[p.mesh][0],buffer);
    for(let j=0;j<3;j++){
      const lower=p.center[j]-p.span[j]*.5,upper=p.center[j]+p.span[j]*.5;
      lo[j]=Math.min(lo[j],lower);hi[j]=Math.max(hi[j],upper);
      loEx[j]=Math.min(loEx[j],lower+p.move[j]);hiEx[j]=Math.max(hiEx[j],upper+p.move[j]);
    }
  }
  const layout=(a,b)=>({size:b.map((v,j)=>v-a[j]),middle:b.map((v,j)=>(v+a[j])*.5)});
  const box=layout(lo,hi),opened=layout(loEx,hiEx),radius=Math.max(...box.size);
  const defaults={az:data.orientation[0],el:data.orientation[1],zoom:1,x:0,y:0};
  const st={...defaults,amount:0,axis:-1,fraction:.5,flip:1,selected:0,alone:false,focus:false};
  function sliceBuffer(target,b,bytes){
    gl.bindBuffer(target,b);gl.bufferData(target,bytes,gl.STATIC_DRAW);
  }
  let base=0,idx=0;
  for(const g of groups){
    g.attributes=gl.createBuffer();g.array=new Float32Array(g.instances.length*28);
    gl.bindBuffer(gl.ARRAY_BUFFER,g.attributes);gl.bufferData(gl.ARRAY_BUFFER,g.array.byteLength,gl.DYNAMIC_DRAW);
    g.gpu=models[g.id].map(([v,i,n,w])=>{
      const vb=gl.createBuffer(),ib=gl.createBuffer(),vao=gl.createVertexArray();
      gl.bindVertexArray(vao);
      sliceBuffer(gl.ARRAY_BUFFER,vb,new Uint8Array(buffer,v,i-v));
      sliceBuffer(gl.ELEMENT_ARRAY_BUFFER,ib,new Uint8Array(buffer,i,n*w));
      base+=i-v;idx+=n*w;
      for(let a=0;a<3;a++)gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(0,3,gl.SHORT,false,10,0);
      gl.vertexAttribPointer(1,3,gl.BYTE,true,10,6);
      gl.vertexAttribPointer(2,1,gl.BYTE,false,10,9);
      gl.bindBuffer(gl.ARRAY_BUFFER,g.attributes);
      for(let a=0;a<7;a++){
        gl.enableVertexAttribArray(3+a);gl.vertexAttribPointer(3+a,4,gl.FLOAT,false,112,a*16);gl.vertexAttribDivisor(a+3,1);
      }
      return {vao,n,t:w===4?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT};
    });
  }
  gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.DITHER);
  // A dedicated single-pixel, 24-bit ID target keeps the scene and multisampled edges untouched.
  const lookup=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,lookup);
  for(const [target,fmt] of [[gl.COLOR_ATTACHMENT0,gl.RGBA8],[gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT16]]){
    const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
    gl.renderbufferStorage(gl.RENDERBUFFER,fmt,1,1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,target,gl.RENDERBUFFER,rb);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  let w=1,h=1,dirty=true,pending=0,active=true,first=true;
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  // Position on a shared clock lets repeated taps and reversals keep each
  // step's timing without restarting the movement already on screen.
  // The whole sequence always takes EXPLODE_MS.
  // An unthreading step gets twice the time of an ordinary one.
  const stepTimes=[0];
  for(const step of path.steps){
    // A dedicated unthreading step ends at release. Ordinary fastener steps
    // also include a longer withdrawal after the screw leaves its thread.
    const unthread=Object.entries(step.threads||{}).some(([id,t])=>
      Math.abs(Math.hypot(...step.moves[id])-t.releaseMm)<1e-6);
    stepTimes.push(stepTimes.at(-1)+(unthread?2:1));
  }
  const timeUnit=EXPLODE_MS/(stepTimes.at(-1)||1);
  stepTimes.forEach((t,i)=>stepTimes[i]=t*timeUnit);
  let motion=null, visibleAmount=0, positionMs=0;
  function finishMove(){
    visibleAmount=st.amount;
    positionMs=stepTimes[Math.round(st.amount*path.steps.length)];
    motion=null;
  }
  function advance(now){
    if(!motion)return;
    const elapsed=Math.max(0,now-motion.start);
    const delta=motion.to-motion.from;
    if(elapsed>=Math.abs(delta)||reduceMotion.matches){finishMove();notify();return}
    positionMs=motion.from+Math.sign(delta)*elapsed;
    const i=stepTimes.findIndex(ms=>ms>=positionMs);
    if(i===0){visibleAmount=0;request();return}
    const t=(positionMs-stepTimes[i-1])/(stepTimes[i]-stepTimes[i-1]);
    const eased=t*t*(3-2*t);
    visibleAmount=(i-1+eased)/path.steps.length;
    request();
  }
  // Sample the existing low-detail mesh once. Only geometry near the base
  // contributes to the soft contact shadow, so overhangs don't enlarge it.
  const shadow=options.shadow===undefined?canvas.previousElementSibling:options.shadow;
  function contactPatch(){
    const layer=box.size[1]*.055, ground=lo[1], rays=Array.from({length:48},(_,j)=>{
      const a=j*Math.PI/24;
      return {x:Math.cos(a),z:Math.sin(a),dot:-Infinity};
    });
    for(const part of parts){
      if(part.center[1]-.5*part.span[1]>ground+layer)continue;
      const [start,stop]=models[part.mesh][0], b=new DataView(buffer,start,stop-start);
      const m=part.matrix,stride=Math.max(1,Math.floor(b.byteLength/40000))*10;
      for(let i=0;i+10<=b.byteLength;i+=stride){
        const x=b.getInt16(i,true)/128,y=b.getInt16(i+2,true)/128,z=b.getInt16(i+4,true)/128;
        if(m[1]*x+m[5]*y+m[9]*z+m[13]>ground+layer)continue;
        const X=m[0]*x+m[4]*y+m[8]*z+m[12], Z=m[2]*x+m[6]*y+m[10]*z+m[14];
        for(const r of rays){
          const dot=X*r.x+Z*r.z;
          if(dot>r.dot){r.dot=dot;r.X=X;r.Z=Z}
        }
      }
    }
    if(!Number.isFinite(rays[0].dot))return null;
    const x0=Math.min(...rays.map(r=>r.X)),z0=Math.min(...rays.map(r=>r.Z));
    const dx=Math.max(...rays.map(r=>r.X))-x0,dz=Math.max(...rays.map(r=>r.Z))-z0;
    if(!dx||!dz)return null;
    const polygon=rays.map(r=>((r.X-x0)/dx*100).toFixed(2)+'% '+((r.Z-z0)/dz*100).toFixed(2)+'%');
    shadow.style.setProperty('--base-shape','polygon('+polygon.join(',')+')');
    return {x0,z0,dx,dz,ground};
  }
  const footprint=shadow?contactPatch():null;
  function groundShadow({center,M,x,y,v,scale,focus}){
    if(!shadow)return;
    const opacity=Math.min(1,v*6,1-visibleAmount*36,(3-st.zoom)*.8);
    if(!footprint||opacity<=0||focus||st.axis>=0||parts.some(p=>p.hidden)){
      shadow.style.opacity=0;return;
    }
    const {x0,z0,dx,dz,ground}=footprint;
    const X=x0-center[0],Z=z0-center[2],Y=ground-center[1];
    const tx=x+scale*(X*M[0]+Z*M[6]),ty=-y-scale*(X*M[1]+Y*M[4]+Z*M[7]);
    shadow.style.opacity=opacity;
    shadow.style.width=dx*scale+'px';
    shadow.style.height=dz*scale+'px';
    shadow.style.transform='matrix('+[M[0],-M[1],M[6],-M[7],tx,ty].join(',')+')';
    shadow.style.setProperty('--softness',Math.min(28,Math.max(3,Math.min(dx,dz)*scale*.035))+'px');
  }
  const stats={bytes:base+idx,frames:0,instances:parts.length,calls:0,triangles:0};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255);
  const faded=[];
  function updateStreams(v){
    faded.length=0;
    for(const g of groups){
      g.count=0;let tail=g.instances.length;
      for(const p of g.instances){
        if(p.hidden||(st.alone&&p.key!==st.selected))continue;
        if(parts.length>240&&st.zoom>1.10){
          const M=v.M,dx=p.center[0]+p.move[0]-v.center[0],dy=p.center[1]+p.move[1]-v.center[1],dz=p.center[2]+p.move[2]-v.center[2];
          const a=Math.hypot(...p.span)*.5*v.scale;
          if(Math.abs((M[0]*dx+M[6]*dz)*v.scale+v.x)>w*.5+a||Math.abs((M[1]*dx+M[4]*dy+M[7]*dz)*v.scale+v.y)>h*.5+a)continue;
        }
        const alpha=p.fade ? (options.fade??.12) : (st.alone?1:(p.opacity??1));
        if(alpha<=0)continue;
        const slot=alpha<1?--tail:g.count++;
        if(alpha<1)faded.push({g,p,slot});
        const b=28*slot;
        g.array.set(p.poseMatrix??p.matrix,b);g.array.set(p.move,b+16);g.array[b+19]=p.key;
        g.array.set(rgb(p.color),b+20);g.array[b+23]=alpha;
        g.array[b+24]=p.metal||0;g.array[b+25]=0;g.array[b+26]=p.key===st.selected&&!st.alone?1:0;
        g.array[b+27]=p.shellRadius;
      }
      if(g.count||tail<g.instances.length){
        gl.bindBuffer(gl.ARRAY_BUFFER,g.attributes);gl.bufferSubData(gl.ARRAY_BUFFER,0,g.array);
      }
    }
    dirty=false;
  }
  function camera(){
    const a=st.az*Math.PI/180,e=st.el*Math.PI/180,c=Math.cos(a),s=Math.sin(a),u=Math.cos(e),v=Math.sin(e);
    const M=[c,-s*v,s*u, 0,u,v, -s,-c*v,c*u];
    const part=parts[st.selected-1];
    const k=visibleAmount, focus=st.alone&&part;
    const visible=layout(path.lo,path.hi);
    const center=focus?part.center.map((n,i)=>n+part.move[i]):visible.middle;
    const span=focus?part.span:visible.size;
    const r=Math.max(...span);
    const xr=Math.abs(c)*span[0]+Math.abs(s)*span[2],yr=Math.abs(v)*(Math.abs(s)*span[0]+Math.abs(c)*span[2])+u*span[1];
    // Zoom toward the size of the finished move from the start, so nothing leaves the frame on the way.
    const end=opened.size,wide=Math.abs(c)*end[0]+Math.abs(s)*end[2],tall=Math.abs(v)*(Math.abs(s)*end[0]+Math.abs(c)*end[2])+u*end[1];
    // Lock the apparent scale through an orbit, including mobile. Expand framing only as parts separate.
    const size0=Math.max(...box.size),aspect=span[1]/r;
    const progress=k*path.steps.length;
    const expand=clamp(progress-path.fixedFrameSteps,0,1);
    const roomW=w*(st.axis>=0?.79:.86), roomH=h*(.9-.05*clamp(progress,0,1));
    const sx=focus?Math.min(w*.84/(1.17*r),h*.88/(1.23*r)):
      Math.min(roomW/(1.12*size0*(1-expand)+wide*1.025*expand),
               roomH/(1.32*size0*(1-expand)+tall*1.025*expand));
    const ax=st.axis;
    const planeW=xr-(ax===1?0:Math.abs(M[3*ax])*span[ax]);
    const planeH=yr-(ax===1?Math.abs(u)*span[1]:Math.abs(M[3*ax+1])*span[ax]);
    const fit=ax<0?sx:Math.min(
       (w-26)/(planeW*1.085+(xr-planeW)*.68),
       (h-32)/(planeH*1.09+(yr-planeH)*.6),
       (w-20)/Math.max(1,(ax===1?xr:(1-expand)*size0*1.10+xr*expand)),
       (h-15)/Math.max(1,yr));
    const scale=Math.max(.01,fit)*st.zoom;
    const x=st.x,y=st.y;
    const plane=[0,0,0,1e6];
    if(st.axis>=0){
      const i=st.axis;plane[i]=st.flip;
      const a=path.lo[i],b=path.hi[i];
      plane[3]=st.flip*(a+(b-a)*st.fraction);
    }
    if(options.frame&&!focus){
      const f=options.frame({M,w,h,progress,path,parts,st,box});
      return {M,x:f.x,y:f.y,scale:f.scale,center:f.center,plane,v,u,focus};
    }
    return {M,x,y,scale,center,plane,v,u,focus};
  }
  let lastView=null;
  function render(pick=null){
    if(w<1||h<1||!active)return;

    if(path.pose(visibleAmount))dirty=true;
    const v=lastView=camera(),px=v.scale,z=1,depth=.45/Math.max(radius,...opened.size);
    if(dirty||parts.length>240)updateStreams(v);
    gl.bindFramebuffer(gl.FRAMEBUFFER,pick?lookup:null);
    gl.viewport(0,0,pick?1:canvas.width,pick?1:canvas.height);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(uni.picking,!!pick);gl.uniformMatrix3fv(uni.camera,false,v.M);
    gl.uniform3fv(uni.center,v.center);gl.uniform4fv(uni.plane,v.plane);
    gl.uniform1f(uni.amount,z);gl.uniform1f(uni.depth,depth);
    gl.uniform2f(uni.scale,2*px/(pick?1:w),2*px/(pick?1:h));
    gl.uniform2f(uni.pan,pick?2*(v.x+w/2-pick[0]):2*v.x/w,pick?2*(v.y+pick[1]-h/2):2*v.y/h);
    if(st.axis<0)gl.enable(gl.CULL_FACE);else gl.disable(gl.CULL_FACE);
    const lod=v.focus||px>3.25?2:px>.54?1:0;
    let calls=0,triangles=0;
    function draw(g,slot=0,count=g.count){
      const b=g.gpu[Math.min(lod,g.gpu.length-1)];gl.bindVertexArray(b.vao);
      if((b.start??0)!==slot){
        gl.bindBuffer(gl.ARRAY_BUFFER,g.attributes);
        for(let a=0;a<7;a++)gl.vertexAttribPointer(3+a,4,gl.FLOAT,false,112,slot*112+a*16);
        b.start=slot;
      }
      gl.drawElementsInstanced(gl.TRIANGLES,b.n,b.t,0,count);
      triangles+=b.n/3*count;calls++;
    }
    for(const g of groups)if(g.count)draw(g);
    if(pick){
      const b=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return b[0]+256*b[1]+65536*b[2];
    }
    gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    // Use individual instance offsets so copies of one part can be switched independently.
    for(const entry of faded){
      const p=entry.p;
      entry.depth=0;
      for(let i=0;i<3;i++)entry.depth+=v.M[3*i+2]*(p.center[i]+p.move[i])+Math.abs(v.M[3*i+2])*p.span[i]*.5;
    }
    faded.sort((a,b)=>a.depth-b.depth);
    for(const {g,slot} of faded){
      gl.colorMask(false,false,false,false);draw(g,slot,1);
      gl.colorMask(true,true,true,true);gl.depthMask(false);draw(g,slot,1);gl.depthMask(true);
    }
    if(st.axis>=0){
      const projected=options.section(v,w,h);
      const ndc=projected.flatMap(([x,y,z])=>[2*x/w-1,1-2*y/h,-z*depth]);
      gl.useProgram(sheetProgram);gl.bindVertexArray(null);
      gl.uniform3fv(sheetPosition,ndc);gl.uniform1f(sheetPixel,canvas.width/w);
      gl.uniform1f(sheetTint,.13);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      gl.depthMask(true);gl.useProgram(pr);
    }
    gl.disable(gl.BLEND);
    groundShadow(v);
    Object.assign(stats,{frames:stats.frames+1,lod,calls,triangles,scale:px});
    if(first){first=false;options.onFirstFrame?.()}
    options.onRender?.(engine);
  }
  function request(change=false){
    if(change)dirty=true;
    if(!pending&&active)pending=requestAnimationFrame(now=>{pending=0;if(active){advance(now);resize(false);render()}});
  }
  function resize(queue=true){
    if(!active)return;
    const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
    const changed=w!==r.width||h!==r.height;
    w=r.width;h=r.height;
    const d=options.pixelRatio?options.pixelRatio(w,h):Math.min(devicePixelRatio||1,3000/Math.max(w,h));
    const W=Math.round(w*d),H=Math.round(h*d);
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
    else if(!changed)return;
    if(queue)request();
  }
  function zoom(f,x=0,y=0){
    const a=st.zoom;st.zoom=clamp(a*f,.15,64);
    st.x=x+(st.x-x)*st.zoom/a;st.y=y+(st.y-y)*st.zoom/a;request();
  }
  function select(i){
    const p=parts[i-1];if(p)p.hidden=false;
    st.selected=i;st.alone=false;notify();request(true);
  }
  function reset(){
    for(const p of parts){p.hidden=false;p.fade=false}
    Object.assign(st,defaults,{alone:false,selected:0,amount:0,axis:-1,fraction:.5,flip:1});finishMove();notify();request(true);
  }
  if(options.controls!==false){
  const pt=new Map();let tap=null,moved=false,origin=null,dist=0,mid=null;
  canvas.onpointerdown=e=>{
    tap=null;canvas.setPointerCapture(e.pointerId);origin=[e.clientX,e.clientY];pt.set(e.pointerId,origin);dist=0;mid=null;
    moved=pt.size>1||e.button!==0||e.shiftKey;
  };
  canvas.onpointermove=e=>{
    if(!pt.has(e.pointerId))return;
    const last=pt.get(e.pointerId),pos=[e.clientX,e.clientY];
    if(!moved&&Math.hypot(pos[0]-origin[0],pos[1]-origin[1])<(e.pointerType==='touch'?8:3))return;
    pt.set(e.pointerId,pos);moved=true;
    const dx=pos[0]-last[0],dy=pos[1]-last[1];
    if(pt.size>1){
      const [a,b]=pt.values(),d=Math.hypot(a[0]-b[0],a[1]-b[1]),m=[(a[0]+b[0])*.5,(a[1]+b[1])*.5];
      if(dist>1)zoom(d/dist);
      if(mid){st.x+=m[0]-mid[0];st.y-=m[1]-mid[1]}
      dist=d;mid=m;
    }else if(e.shiftKey||e.buttons>1){st.x+=dx;st.y-=dy}
    else{st.az-=dx*.36;st.el=clamp(st.el+dy*.36,-89.98,89.98)}
    request();
  };
  canvas.onpointerup=e=>{
    if(!moved&&pt.size===1&&pt.has(e.pointerId)){
      const r=canvas.getBoundingClientRect();
      tap=[e.clientX-r.left,e.clientY-r.top];
    }
    pt.delete(e.pointerId);dist=0;mid=null;
  };
  // Change layout after the browser targets its click. Touch can otherwise hit
  // a newly opened panel button in the same tap that picked the model.
  canvas.onclick=()=>{
    const pos=tap;tap=null;
    if(pos)onPick(render(pos)||0);
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{pt.delete(e.pointerId);moved=true};
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();const r=canvas.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY*.0019),e.clientX-r.left-w/2,h/2-(e.clientY-r.top)-(h>550?27:6));
  },{passive:false});
  }
  function toStep(target,{instant=false}={}){
    const n=path.steps.length;
    if(!n||!Number.isInteger(target)||target<0||target>n)throw Error('Invalid assembly step');
    st.amount=target/n;
    const to=stepTimes[target];
    if(instant||!active||to===positionMs||reduceMotion.matches)finishMove();
    else motion={from:positionMs,to,start:performance.now()};
    notify();request();
  }
  // Use the already loaded mesh and shader for the visible list rows. The small
  // offscreen buffer doesn't resize the main canvas or change the scene pose.
  let thumbnailTarget;
  function thumbnail(p,size=128){
    const group=groups[p.mesh],mesh=group.gpu[1]||group.gpu[0];
    if(!thumbnailTarget){
      thumbnailTarget=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,thumbnailTarget);
      for(const [attachment,kind] of [[gl.COLOR_ATTACHMENT0,gl.RGBA8],[gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT16]]){
        const target=gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER,target);
        gl.renderbufferStorage(gl.RENDERBUFFER,kind,size,size);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,target);
      }
    }
    const pixels=new Uint8ClampedArray(size*size*4);
    const attrs=new Float32Array(28);
    attrs.set(p.matrix);attrs.set(rgb(p.color),20);attrs[23]=1;attrs[24]=p.metal||0;
    attrs[27]=p.shellRadius;
    const az=defaults.az*Math.PI/180,el=defaults.el*Math.PI/180;
    const c=Math.cos(az),s=Math.sin(az),u=Math.cos(el),v=Math.sin(el);
    const scale=1.48/Math.max(.01,...p.span);
    try{
      gl.bindFramebuffer(gl.FRAMEBUFFER,thumbnailTarget);
      gl.viewport(0,0,size,size);gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.CULL_FACE);
      gl.uniform1i(uni.picking,0);gl.uniformMatrix3fv(uni.camera,false,[c,s*v,s*u,0,-u,v,-s,c*v,c*u]);
      gl.uniform3fv(uni.center,p.center);gl.uniform4f(uni.plane,0,0,0,1e6);
      gl.uniform1f(uni.amount,0);gl.uniform1f(uni.depth,scale*.35);
      gl.uniform2f(uni.scale,scale,scale);gl.uniform2f(uni.pan,0,0);
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,group.attributes);
      // A transparent copy of this mesh may have used a nonzero instance offset.
      if(mesh.start){
        for(let a=0;a<7;a++)gl.vertexAttribPointer(3+a,4,gl.FLOAT,false,112,a*16);
        mesh.start=0;
      }
      gl.bufferSubData(gl.ARRAY_BUFFER,0,attrs);
      gl.drawElementsInstanced(gl.TRIANGLES,mesh.n,mesh.t,0,1);
      gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(pixels.buffer));
      return new ImageData(pixels,size,size);
    }finally{
      gl.bindBuffer(gl.ARRAY_BUFFER,group.attributes);
      if(group.array.length)gl.bufferSubData(gl.ARRAY_BUFFER,0,group.array,0,28);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.viewport(0,0,canvas.width,canvas.height);
    }
  }

  // Screen position of a point on a part, in its current pose. The point is in assembled mm.
  function project(p,point){
    const v=lastView,m=v.M,d=point.map((n,i)=>n+p.move[i]-v.center[i]);
    return [w/2+v.x+v.scale*(m[0]*d[0]+m[3]*d[1]+m[6]*d[2]),
            h/2-v.y-v.scale*(m[1]*d[0]+m[4]*d[1]+m[7]*d[2])];
  }
  const engine={st,thumbnail,request,select,reset,stats,zoom,defaults,toStep,path,project,parts,
    get moving(){return !!motion},get amount(){return visibleAmount},get size(){return [w,h]},
    get exploded(){return st.amount===1&&!motion},
    active(b){active=b;if(b){resize();request(true);notify()}else finishMove()}};
  new ResizeObserver(resize).observe(canvas);resize();
  return engine;
}

// Every part leaves at once, in a straight line to where its recorded steps end (Taylor, 2026-12-22).
// The rounds keep their full step lists, so using data.order here again brings the steps back.
function oneMove(order){
  const moves={};
  for(const step of order||[])for(const [id,v] of Object.entries(step.moves||{}))
    moves[id]=(moves[id]||[0,0,0]).map((n,j)=>n+v[j]);
  return Object.keys(moves).length?[{moves}]:[];
}
// The assembly list is the source of truth. Reverse its steps for disassembly.
function makePath(data) {
  const parts=data.components, index=new Map(parts.map((p,i)=>[p.n,i]));
  const steps=oneMove(data.order).reverse();
  const pos=parts.map(()=>[0,0,0]), poses=[pos.map(a=>a.slice())];
  const threads=new Map(), turns=new Map();
  const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  for(const [k,s] of steps.entries()){
    for(const [id,t] of Object.entries(s.turns||{})){
      const i=index.get(id), p=parts[i], travel=s.moves[id];
      if(!p || turns.has(i) || threads.has(i) || pos[i][0]!==0 || pos[i][2]!==0 ||
         !vec(travel) || travel.some(v=>v!==0) || !vec(t?.axisPoint) ||
         !Number.isFinite(t.degrees) || t.degrees===0 ||
         p.matrix?.length!==16 || !p.matrix.every(Number.isFinite))throw Error('Invalid rotation for '+id);
      turns.set(i,{...t,k,matrix:p.matrix.slice()});
    }
    for(const [id,t] of Object.entries(s.threads||{})){
      const i=index.get(id), p=parts[i], travel=s.moves[id];
      const axis=t?.axis??[0,1,0], travelLength=vec(travel)?Math.hypot(...travel):0;
      if(!p||threads.has(i)||turns.has(i)||!vec(t?.axisPoint)||!vec(axis)||!Number.isFinite(t.pitchMm)||t.pitchMm===0||
        !Number.isFinite(t.releaseMm)||t.releaseMm<=0||travelLength+1e-6<t.releaseMm||
        Math.abs(Math.hypot(...axis)-1)>1e-6||axis.some((v,j)=>Math.abs(v*travelLength-travel[j])>1e-4)||
        p.matrix?.length!==16||!p.matrix.every(Number.isFinite)) throw Error('Invalid screw path '+id);
      threads.set(i,{...t,k,axis,travel:travelLength,matrix:p.matrix.slice()});
    }
    for(const [id,v] of Object.entries(s.moves)){
      const i=index.get(id);
      if(i===undefined || !vec(v))throw Error('Invalid path for '+id);
      v.forEach((x,j)=>pos[i][j]+=x);
    }
    poses.push(pos.map(a=>a.slice()));
  }

  // In column-major order, rotate the seated basis and origin about the
  // fixed rotation axis. WebGL adds travel once, separately from this transform.
  function rotateY(p,t,angle){
    if(angle===0){p.poseMatrix=null;return}
    // Snap the quarter-turn endpoint to keep on-axis alignment exact.
    const clean=v=>Math.abs(v)<1e-14 ? 0 : v;
    const c=clean(Math.cos(angle)), s=clean(Math.sin(angle));
    const [x,,z]=t.axisPoint, M=p.matrix, T=t.matrix;
    for(let j=0;j<16;j+=4){
      const px=j===12?x:0, pz=j===12?z:0, a=M[j]-px, b=M[j+2]-pz;
      T[j]=px+c*a+s*b;
      T[j+2]=pz-s*a+c*b;
    }
    p.poseMatrix=T;
  }

  function spin(p,t,theta){
    if(!theta){p.poseMatrix=null;return}
    const [x,y,z]=t.axis, a=t.axisPoint, m=p.matrix, out=t.matrix;
    const co=Math.cos(theta), si=Math.sin(theta);
    for(let i=0;i<16;i+=4){
      const dx=m[i]-(i===12?a[0]:0),dy=m[i+1]-(i===12?a[1]:0),dz=m[i+2]-(i===12?a[2]:0);
      const d=(1-co)*(x*dx+y*dy+z*dz);
      out[i]=dx*co+si*(y*dz-z*dy)+x*d+(i===12?a[0]:0);
      out[i+1]=dy*co+si*(z*dx-x*dz)+y*d+(i===12?a[1]:0);
      out[i+2]=dz*co+si*(x*dy-y*dx)+z*d+(i===12?a[2]:0);
    }
    p.poseMatrix=out;
  }
  const lo=[0,0,0],hi=[0,0,0];
  let last=-1;
  function pose(t){
    if(t===last)return false;
    last=t;
    // Interpolate actual rigid movements in order. Keep exact poses at every boundary.
    const raw=Math.min(steps.length,Math.max(0,t*steps.length));
    const step=Math.abs(raw-Math.round(raw))<1e-10?Math.round(raw):raw;
    const i0=Math.floor(step),u=step-i0,pose=poses[i0],next=poses[Math.ceil(step)];
    const progress=k=>Math.max(0,Math.min(1,step-k));
    lo.fill(Infinity);hi.fill(-Infinity);
    parts.forEach((p,i)=>{
      for(let j=0;j<3;j++)p.move[j]=pose[i][j]+(next[i][j]-pose[i][j])*u;
      const screw=threads.get(i);
      if(screw)spin(p,screw,2*Math.PI*(Math.min(screw.releaseMm,screw.travel*progress(screw.k))/screw.pitchMm));
      const turn=turns.get(i);
      if(turn){
        const factor=progress(turn.k);
        rotateY(p,turn,turn.degrees*factor*Math.PI/180);
      }
      for(let j=0;j<3;j++){
        if(turn && j!==1){
          // Fixed sweep radius avoids camera pumping as the rim turns.
          const r=p.sweepRadius??Math.hypot(
            Math.abs(p.center[0]-turn.axisPoint[0])+p.span[0]/2,
            Math.abs(p.center[2]-turn.axisPoint[2])+p.span[2]/2);
          const o=turn.axisPoint[j]+p.move[j];
          lo[j]=Math.min(lo[j],o-r);
          hi[j]=Math.max(hi[j],o+r);
          continue;
        }
        const x=p.center[j]+p.move[j];
        lo[j]=Math.min(lo[j],x-p.span[j]*.5);
        hi[j]=Math.max(hi[j],x+p.span[j]*.5);
      }
    });
    return true;
  }
  return {pose,steps,poses,lo,hi,fixedFrameSteps:Math.max(0,...Array.from(turns.values(),t=>t.k+1))};
}

// Public models keep one detail level. Byte planes are stored together and
// indices are signed deltas, so the same mesh compresses to about half.
// Restores the buffer and level table that createEngine expects.
async function readPublicModel(response){
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const raw=await new Response(stream).arrayBuffer();
  const size=new DataView(raw).getUint32(0,true);
  const model=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,4,size)));
  if(model.schema!=='public-model/1')throw Error('Unsupported model');
  let from=4+size,to=0;
  const total=model.meshes.reduce((n,[nv,ni])=>n+Math.ceil(nv*10/4)*4+ni*4,0);
  const buffer=new ArrayBuffer(total),out=new Uint8Array(buffer),bytes=new Uint8Array(raw);
  const plane=(count,stride)=>{
    for(let k=0;k<stride;k++)for(let i=0;i<count;i++)out[to+i*stride+k]=bytes[from+k*count+i];
    from+=count*stride;
  };
  model.levels=model.meshes.map(([nv,ni])=>{
    const v=to;plane(nv,10);to+=Math.ceil(nv*10/4)*4;
    const at=to;plane(ni,4);
    const index=new Uint32Array(buffer,at,ni);
    for(let i=1;i<ni;i++)index[i]+=index[i-1];
    to+=ni*4;
    return [[v,at,ni,4]];
  });
  return {model,buffer};
}

window.Model3D=Object.freeze({createEngine,readPublicModel});
})();
