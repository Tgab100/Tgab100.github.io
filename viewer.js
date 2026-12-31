// A canvas that changes size is empty until it is drawn again. drawNow() does the next frame's work at once, so
// no frame ever shows it empty or stretched.
const jobs=new Map(),later=window.requestAnimationFrame.bind(window),never=window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame=f=>{const id=later(t=>{jobs.delete(id);f(t)});jobs.set(id,f);return id};
window.cancelAnimationFrame=id=>{jobs.delete(id);never(id)};
function drawNow(){const t=performance.now();for(const [id,f] of [...jobs]){never(id);jobs.delete(id);f(t)}}
// "Take a closer look": pick a part and the camera goes to it.
// One spring drives the camera, so a tap in the middle of a move turns it round from where it is.
const still=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// The names of the parts stand in a row under the model: always on a phone, and wherever the words stand beside the stage.
const inRow=root=>root.clientWidth<760||!!root.closest('.pick');
// Per model. parts = component names in the model file. mm = how many millimeters of the model fill the view.
// whole, apart = the outermost points as [height, distance from the turning axis], measured from every part, so the
// view always has room for a full turn. pose picture: size and center in mm at the starting angle.
// clear = parts that turn see-through, solo = everything else turns see-through, swing = parts that turn on their hinge.
const MODELS={
  falcon:{whole:[[106,88.3],[-23,43.2],[-21.4,108.2],[-10.2,202.5],[18,279.9]],apart:[[286.8,67.8],[-59,43.7],[-45,115.5],[-10,209.5],[265.5,102.8],[216.6,158],[73,279.9]],mid:41.8,
    reach:[279.9,193.3],pivot:[0,71.2],size:[454.66,195.2],photo:[-52.37,-26.41],angle:[218,22],pose:'img/pose_fal.webp',
    looks:{
      shell:{at:['25','9','15','106'],az:250,el:14,mm:330},
      lid:{at:['25'],az:236,el:30,mm:300,swing:{parts:['25','0','16'],y:50,z:-30,deg:24}},
      battery:{at:['26'],az:236,el:24,mm:270,clear:['25','9','15','106','37','49','47']},
      motors:{at:['17'],az:196,el:26,mm:150},
      arms:{at:['5','89','3','93'],az:200,el:46,mm:420,solo:['5','89','3','93']},
    }},
  skyhopper:{whole:[[224.7,152],[223.2,155.4],[-1.7,43.7],[0,196.5],[29.5,263.2]],apart:[[374.7,207],[373,210.5],[-45.7,44.4],[-2,203],[83.5,263.2]],mid:111.9,
    reach:[263.3,272.3],pivot:[0,31.75],size:[416.73,322.71],photo:[-39.85,-11.4],angle:[218,22],pose:'img/pose_sky.webp',
    looks:{
      shell:{at:['2'],az:236,el:20,mm:400,up:40,swing:{parts:['2','7'],y:10,z:-85,deg:38}},
      frame:{at:['4','5','2'],az:236,el:26,mm:330,solo:['4','5','2','9','62','86']},
      arms:{at:['1','8','6','10'],az:200,el:46,mm:430,solo:['1','8','6','10']},
      battery:{at:['7'],az:212,el:40,mm:260},
    }},
  'five-inch':{whole:[[108.5,91],[-49.4,51.6],[-42.4,87.6],[-10.3,144.6],[26.8,199.3]],apart:[[378.5,102],[-94.4,51.6],[-48.9,149.2],[172,219.4],[60.7,199.3]],mid:30.3,
    reach:[219.4,256.5],pivot:[0,-10.55],size:[370.53,165.72],photo:[-4.85,-15.46],angle:[38,22],pose:'img/pose_fin.webp',
    looks:{
      frame:{at:['58','59'],az:20,el:34,mm:330,solo:['58','59']},
      electronics:{at:['36','0','42'],az:62,el:30,mm:200,clear:['58','47','57','32','33','30','34']},
      battery:{at:['58'],az:40,el:44,mm:220},
    }},
  'smart-pot':{air:.8,whole:[[139.1,115.5],[-67.8,86],[-64.5,98.9]],apart:[[503.7,115.6],[-245.8,86],[-230.5,98.7],[-64,218.3],[106,236.4],[3,236.5]],mid:35.6,
    reach:[236.8,392.9],pivot:[0,0],size:[209.02,257.07],photo:[0,1.83],angle:[220,19],pose:'img/pot_card.webp',
    looks:{
      cells:{at:['13','19','7'],az:222,el:28,mm:340,up:-24,solo:['13','19','7','8','14','20','0']},
      board:{at:['38'],az:180,el:10,mm:190,clear:['47','25','39','61']},
      battery:{at:['33'],az:226,el:14,mm:170,clear:['47','25','61']},
      basin:{at:['25'],az:220,el:16,mm:330,solo:['25','1','26','32']},
    }},
};
const loading=new Map(),fetching=new Map();
// Fetched as soon as a page starts to open, unpacked only once it has arrived, so the opening stays smooth.
let catalog;
function pull(name){
  if(!fetching.has(name))fetching.set(name,(async()=>{
    catalog??=fetch('models/index.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Model list unavailable');return r.json()}).catch(e=>{catalog=null;throw e});
    const file=(await catalog)[name].model,r=await fetch('models/'+file);
    if(!r.ok)throw Error('Model unavailable');
    return r.arrayBuffer();
  })().catch(e=>{fetching.delete(name);throw e}));
  return fetching.get(name);
}
function load(name){
  if(!loading.has(name))loading.set(name,pull(name).then(b=>Model3D.readPublicModel(new Response(b)))
    .then(m=>{fetching.delete(name);return m}).catch(e=>{loading.delete(name);throw e}));
  return loading.get(name);
}

function Viewer(root){
  const name=root.dataset.model,set=MODELS[name],canvas=root.querySelector('canvas'),poster=root.querySelector('.poster'),
    panel=root.querySelector('.panel'),surface=root.querySelector('.surface');
  const KEYS=['az','el','cx','cy','cz','ls','x','y','swing','ak','ax','ay'];
  let engine,look=null,open=false,cur=null,to=null,speed={},frame=0,then=0,shown=false,turned=[0,0],nudged=false,roam=false,box=null,known=[0,0],rush=0,callouts,swinger=null,flying=false;
  const phone=()=>inRow(root),group=!!root.closest('.pick');
  // The part of the stage that belongs to the model: right of the names on a computer, above them on a phone.
  function region(close=look,apart=false){
    // Going back from full screen, the model aims for the stage's place on the page.
    const w=box?box.w:root.clientWidth,h=box?box.h:root.clientHeight,l=box?box.x:0,t=box?box.y:0;
    // On a phone the open card needs more room at the bottom than the row of names.
    // In a group the row of names is away while the parts are apart, so the parts get its room too.
    const big=w>=760,top=big?84:group&&!apart&&h>=380?48:64;
    if(phone())return {x:l,y:t+top,w,h:h-top-(close?(+panel.dataset.card||150)+(group?26:30):apart&&group?14:big?92:78)};
    const x=panel.offsetLeft+panel.offsetWidth+16;
    return {x:l+x,y:t+24,w:w-x-24,h:h-48};
  }
  // The size and height at which the whole model stays in view through a full turn, at this tilt.
  function fit(points,tilt,R){
    const c=Math.cos(tilt*Math.PI/180),s=Math.abs(Math.sin(tilt*Math.PI/180));
    let up=-1/0,down=1/0,out=0;
    for(const [y,r] of points){up=Math.max(up,y*c+r*s);down=Math.min(down,y*c-r*s);out=Math.max(out,r)}
    const air=points===set.whole&&set.air||1,big=group||root.classList.contains('free');
    // On a phone a drone may use the width up to the edges. It stays inside them in a full turn.
    const wide=group&&R.w<760&&points===set.whole?Math.min(R.w*.95/(2*out),R.w*.92/set.size[0]):R.w*(big?.94:.84)*air/(2*out);
    return {k:Math.min(wide,R.h*(big?.9:.82)*air/(up-down)),middle:(up+down)/2};
  }
  function placePoster(){
    const R=region(),{k,middle}=fit(set.whole,set.angle[1],R),dx=set.photo[0]*k,dy=(set.photo[1]+set.mid*Math.cos(set.angle[1]*Math.PI/180)-middle)*k;
    poster.style.cssText='width:'+set.size[0]*k+'px;height:'+set.size[1]*k+'px;left:'+(R.x+R.w/2+dx-set.size[0]*k/2)+'px;top:'+(R.y+R.h/2-dy-set.size[1]*k/2)+'px';
  }
  const plan=R=>{
    const small=phone(),rows=small&&set.reach[1]<set.reach[0]*1.3,beside=rows?30:small?100:190,above=rows?group?38:44:34;
    return {rows,edge:small?8:4,scale:Math.min((R.w/2-beside)/set.reach[0],(R.h/2-above)/set.reach[1])};
  };
  // Where the camera stands when the parts are fully apart, at this tilt.
  function wide(el){
    const R=region(null,true),{k:room,middle}=fit(set.apart,el,R),k=Math.min(room,plan(R).scale);
    return {ak:Math.log(k),ax:R.x+R.w/2-root.clientWidth/2,ay:root.clientHeight/2-R.y-R.h/2-middle*k};
  }
  const aim=()=>{const a=near();return Object.assign(a,wide(a.el))};
  function near(){
    const R=region(),w=root.clientWidth,h=root.clientHeight,mx=R.x+R.w/2-w/2,my=h/2-(R.y+R.h/2);
    // Whole, or turned by hand from a close view: the model stands in the middle of its space and all of it shows.
    const f=look&&set.looks[look];
    // On a phone the whole drone stays in view over the open card. Full screen has the room to go closer.
    if(!look||roam||group&&R.w<760&&!root.classList.contains('free')){
      const az=(f?f.az:set.angle[0])+turned[0],el=(f?f.el:set.angle[1])+turned[1],{k,middle}=fit(set.whole,el,R);
      return {az,el,cx:set.pivot[0],cy:0,cz:set.pivot[1],ls:Math.log(k),x:mx,y:my-middle*k,swing:f?.swing?1:0};
    }
    const box=[[1/0,1/0,1/0],[-1/0,-1/0,-1/0]];
    for(const p of engine.parts)if(f.at.includes(p.n))for(let j=0;j<3;j++){
      box[0][j]=Math.min(box[0][j],p.center[j]-p.span[j]/2);box[1][j]=Math.max(box[1][j],p.center[j]+p.span[j]/2);
    }
    const c=box[0].map((a,j)=>(a+box[1][j])/2),k=Math.min(R.w,R.h*1.35)*.88/f.mm;
    return {az:f.az+turned[0],el:f.el+turned[1],cx:c[0],cy:c[1]+(f.up||0),cz:c[2],ls:Math.log(k),x:mx,y:my,swing:f.swing?1:0};
  }
  // The camera backs off exactly as far as the parts have come apart, so assembling is the same film in reverse.
  function framing(){
    const k0=Math.exp(cur.ls),a=engine?engine.amount:0;
    if(!a)return {center:[cur.cx,cur.cy,cur.cz],scale:k0,x:cur.x,y:cur.y};
    const k1=Math.exp(cur.ak),x1=cur.ax,y1=cur.ay,mix=(p,q)=>p+(q-p)*a,k=1/mix(1/k0,1/k1);
    return {center:[mix(cur.cx,set.pivot[0]),mix(cur.cy,0),mix(cur.cz,set.pivot[1])],scale:k,x:mix(cur.x/k0,x1/k1)*k,y:mix(cur.y/k0,y1/k1)*k};
  }
  // How solid each part should be in this look.
  function solidity(p){
    if(open||!look)return p.solid;
    const f=set.looks[look];
    if(f.clear?.includes(p.n))return .13;
    if(f.solo&&!f.solo.includes(p.n))return .13;
    return p.solid;
  }
  function hinge(){
    if(!swinger)return;
    const a=-swinger.deg*Math.PI/180*cur.swing,c=Math.cos(a),s=Math.sin(a);
    for(const p of engine.parts)if(swinger.parts.includes(p.n)){
      if(cur.swing<.0005){p.poseMatrix=null;continue}
      const m=p.matrix,o=p.turnedMatrix??=m.slice();
      for(let i=0;i<16;i+=4){
        const y=m[i+1]-(i===12?swinger.y:0),z=m[i+2]-(i===12?swinger.z:0);
        o[i]=m[i];o[i+1]=y*c-z*s+(i===12?swinger.y:0);o[i+2]=y*s+z*c+(i===12?swinger.z:0);
      }
      p.poseMatrix=o;
    }
  }
  function step(now){
    frame=0;
    if(!engine||!shown)return;
    const dt=clamp((now-then)/1000,.001,.034);then=now;
    let busy=false,dirty=false;
    // A finger is answered at once, a pick takes about 0.9 s.
    for(const k of KEYS){
      const pull=held&&(k==='az'||k==='el')?40:now<rush?10:6.2,e=Math.exp(-pull*dt);
      const off=cur[k]-to[k],push=(speed[k]||0)+pull*off;
      const next=to[k]+(off+push*dt)*e;speed[k]=((speed[k]||0)-pull*push*dt)*e;
      const near=k==='ls'||k==='ak'||k==='swing'?.0008:.04;
      if(Math.abs(next-to[k])<near&&Math.abs(speed[k])<near*20){cur[k]=to[k];speed[k]=0}else{cur[k]=next;busy=true}
    }
    if(swinger){hinge();dirty=true;if(!to.swing&&cur.swing===0)swinger=null}
    for(const p of engine.parts){
      const goal=solidity(p),was=p.opacity;
      if(was===goal)continue;
      const v=was+(goal-was)*(1-Math.exp(-dt*7));
      p.opacity=Math.abs(v-goal)<.006?goal:v;dirty=busy=true;
    }
    engine.st.az=cur.az;engine.st.el=cur.el;
    engine.request(dirty);
    if(busy)go();
  }
  function go(){if(!frame){frame=requestAnimationFrame(step)}}
  function move(){
    if(!engine)return;
    to=aim();
    // The short way round.
    to.az=cur.az+((to.az-cur.az+540)%360+360)%360-180;
    if(still.matches){Object.assign(cur,to);speed={};for(const p of engine.parts)p.opacity=solidity(p);hinge();engine.request(true)}
    if(!frame)then=performance.now();
    go();
  }
  function start({model,buffer}){
    for(const p of model.components)p.solid=p.opacity??=1;
    engine=Model3D.createEngine(canvas,model,buffer,()=>{},()=>{},{controls:false,shadow:null,
      frame:()=>cur?framing():{center:[0,0,0],scale:1,x:0,y:0},
      onRender:()=>callouts?.(open&&engine.amount>.93),
      pixelRatio:w=>Math.min(devicePixelRatio||1,2,2400/Math.max(1,w))});
    cur=aim();to={...cur};
    // The names live in the model's part of the stage, so they never cross the list.
    const holder=root.querySelector('.names');holder.dataset.model=name;
    let R=region(null,true);
    const inside={parts:engine.parts,get size(){return [R.w,R.h]},request:()=>engine.request(),project:(p,a)=>{const [x,y]=engine.project(p,a);return [x-R.x,y-R.y]}};
    const draw=makeCallouts(holder,inside,model.labels,(w,h)=>{
      const {rows,edge,scale}=plan(R);
      if(!rows)return {rows,edge:Math.max(edge,w/2-set.reach[0]*scale-170),lo:14,hi:h-10};
      const tall=set.reach[1]*scale+18;
      return {rows,first:Math.max(12,h/2-tall),last:Math.min(h-12,h/2+tall),lo:10,hi:w-10};
    });
    callouts=show=>{R=region(null,true);holder.style.cssText='left:'+R.x+'px;top:'+R.y+'px;width:'+R.w+'px;height:'+R.h+'px';draw(show)};
    engine.st.az=cur.az;engine.st.el=cur.el;
    engine.active(shown);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{root.classList.add('ready');if(look||open)apply()}));
  }
  // Once per model: a small turn there and back says "this one turns".
  function nudge(){
    if(nudged||still.matches||look||open||!engine)return;
    nudged=true;turned=[-34,0];move();
    setTimeout(()=>{if(turned[0]===-34&&!look&&!open&&!held){turned=[0,0];move()}},620);
  }
  function apply(){
    if(!engine)return;
    const f=look&&set.looks[look];
    if(f?.swing)swinger=f.swing;
    engine.active(true);
    const steps=open?engine.path.steps.length:0;
    if(engine.st.amount!==(open?1:0))engine.toStep(steps);
    move();
  }
  // Drag to turn. Up and down still scrolls the page on a phone.
  let held=null;
  surface.addEventListener('pointerdown',e=>{if(!engine||e.button)return;held={x:e.clientX,y:e.clientY,a:turned.slice(),v:0,t:e.timeStamp};surface.setPointerCapture(e.pointerId)});
  surface.addEventListener('pointermove',e=>{
    if(!held)return;
    if(!roam&&Math.hypot(e.clientX-held.x,e.clientY-held.y)<4)return;
    roam=true;root.classList.add('turned');
    const x=held.a[0]-(e.clientX-held.x)*.4,dt=Math.max(1,e.timeStamp-held.t);
    held.v=.7*held.v+.3*(x-turned[0])/dt;held.t=e.timeStamp;
    const base=look?set.looks[look].el:set.angle[1];
    turned=[x,clamp(held.a[1]+(e.pointerType==='mouse'||root.classList.contains('free')?(e.clientY-held.y)*.3:0),-base-20,88-base)];
    to=aim();const lap=Math.round((cur.az-to.az)/360)*360;to.az+=lap;
    if(!frame)then=performance.now();
    go();
  });
  const drop=()=>{if(!held)return;const coast=still.matches?0:clamp(held.v*170,-160,160);held=null;turned[0]+=coast;to=aim();to.az+=Math.round((cur.az+coast-to.az)/360)*360;go()};
  for(const n of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(n,drop);
  surface.addEventListener('keydown',e=>{
    const d={ArrowLeft:[14,0],ArrowRight:[-14,0],ArrowUp:[0,8],ArrowDown:[0,-8]}[e.key];
    if(!d)return;e.preventDefault();turned=[turned[0]+d[0],clamp(turned[1]+d[1],-40,60)];roam=true;root.classList.add('turned');move();
  });
  new ResizeObserver(()=>{placePoster();const now=[root.clientWidth,root.clientHeight];if(now+''===known+'')return;known=now;if(engine){cur&&(to=aim(),to.az+=Math.round((cur.az-to.az)/360)*360,Object.assign(cur,to),speed={});engine.request()}}).observe(root);
  placePoster();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();engine=null;root.classList.remove('ready')});
  canvas.addEventListener('webglcontextrestored',()=>load(name).then(start));
  return {
    look(id,apart=false){look=id;open=apart;roam=false;turned=[0,0];root.classList.remove('turned');apply()},
    show(on){
      shown=on;if(flying&&!on)return;
      if(on&&!engine)load(name).then(m=>engine||start(m)).catch(e=>{console.warn(e);root.classList.add('flat')});
      engine?.active(on);
      if(on&&engine){engine.request(true);then=performance.now();go()}
    },
    // The stage changed its place or size: the model stays where the eye sees it and moves on from there.
    carry(was){
      known=[root.clientWidth,root.clientHeight];placePoster();if(!engine)return;
      const now=root.getBoundingClientRect(),dx=was.left+was.width/2-now.left-now.width/2,dy=now.top+now.height/2-was.top-was.height/2;
      cur.x+=dx;cur.ax+=dx;cur.y+=dy;cur.ay+=dy;rush=performance.now()+900;move();engine.active(true);drawNow();
    },
    box(b){box=b;rush=performance.now()+900;if(engine)move()},
    // The page closes while the model is turned, zoomed or taken apart. A copy of it flies along and goes back to the
    // still picture's pose on the way, following the clock of the flight. Nothing to do if it already stands like that.
    flight(){
      if(!engine||!root.classList.contains('ready'))return null;
      if(!look&&!engine.amount&&!roam&&Math.abs(cur.az-set.angle[0])<.5&&Math.abs(cur.el-set.angle[1])<.5&&!cur.swing)return null;
      held=null;engine.request(true);drawNow();
      const c=document.createElement('canvas'),ink=c.getContext('2d');c.width=canvas.width;c.height=canvas.height;ink.drawImage(canvas,0,0);
      const was={look,open,turned,roam},from={...cur},solid=engine.parts.map(p=>p.opacity),apart=engine.amount>0;
      look=null;open=false;turned=[0,0];roam=false;const goal=aim();({look,open,turned,roam}=was);
      goal.az=from.az+((goal.az-from.az+540)%360+360)%360-180;
      cancelAnimationFrame(frame);frame=0;flying=true;
      // The engine's own next frame is held back and run with the time of the flight.
      const taken=old=>{let f=null;for(const [id,g] of [...jobs])if(!old.has(id)){never(id);jobs.delete(id);f=g}return f};
      let queued=taken(new Set()),zero=0,loop=0;
      if(apart){engine.toStep(0);zero=performance.now();queued??=taken(new Set())}
      const paint=s=>{
        const k=s*s*(3-2*s);
        for(const key of KEYS)cur[key]=from[key]+(goal[key]-from[key])*k;
        engine.parts.forEach((p,n)=>p.opacity=solid[n]+(p.solid-solid[n])*k);hinge();
        engine.st.az=cur.az;engine.st.el=cur.el;
        if(!queued){const old=new Set(jobs.keys());engine.request(true);queued=taken(old)}else engine.request(true);
        const f=queued,old=new Set(jobs.keys());queued=null;f?.(zero+Math.min(s*2000,1999));queued=taken(old);
        ink.clearRect(0,0,c.width,c.height);ink.drawImage(canvas,0,0);
      };
      return {canvas:c,
        run(clock,time){let last=0;const tick=()=>{loop=later(tick);const s=clamp((clock.currentTime||0)/time,0,1);if(s!==last)paint(last=s)};tick()},
        // As it was before the flight. If the page is really gone, home() follows.
        stop(){
          never(loop);flying=false;Object.assign(cur,from);engine.parts.forEach((p,n)=>p.opacity=solid[n]);hinge();
          const f=queued;queued=null;f?.(performance.now());
          if(apart)engine.toStep(open?engine.path.steps.length:0,{instant:true});
          engine.active(false);
        }};
    },
    // Back to the pose of the still picture, without a move. For when nobody is looking.
    home(){
      turned=[0,0];roam=false;held=null;root.classList.remove('turned');
      if(!engine||look||open)return;
      engine.toStep(0,{instant:true});to=aim();cur={...to};speed={};
      for(const p of engine.parts)p.opacity=p.solid;hinge();swinger=null;engine.active(false);
    },
    // Is any of the drawn model inside this part of the screen?
    covers(r){
      if(!engine)return false;engine.request(true);drawNow();
      const b=canvas.getBoundingClientRect(),q=canvas.width/b.width,c=document.createElement('canvas');c.width=Math.ceil(r.width/2);c.height=Math.ceil(r.height/2);
      const x=c.getContext('2d');x.drawImage(canvas,(r.left-b.left)*q,(r.top-b.top)*q,r.width*q,r.height*q,0,0,c.width,c.height);
      const d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>40)n++;return n>2;
    },
    pull(){pull(name).catch(()=>{})},nudge,get ready(){return !!engine}
  };
}
