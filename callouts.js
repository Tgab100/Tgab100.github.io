// Part names around an open model. First written for orbit.js.
const Motion={fast:150};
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
  // On the smallest phones the names stand closer together, or two rows couldn't hold them.
  const space=()=>engine.size[0]<350?8:16;
  // The nearest places to where the names want to be that leave a clear gap between them.
  function spread(list,rows,lo,hi){
    const size=n=>rows?n.width+space():n.height+(layer.classList.contains('narrow')?11:18),groups=[];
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
    const full=list=>list.reduce((sum,n)=>sum+n.width+space(),-space())>hi-lo;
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

