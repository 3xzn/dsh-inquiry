// Offline SVG renderer. The layout only uses the current projection of the snapshot.
function atlasMap(root, choose, describe) {
  const tip=document.getElementById('tip')
  function svg(parent,tag,attributes={},text){
    const e=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attributes))e.setAttribute(k,v)
    if(text!=null)e.textContent=text
    parent.append(e)
    return e
  }
  const defs=svg(root,'defs')
  for(const [i,color] of ['#8291ae','#4265e4','#b37d35'].entries()){
    const marker=svg(defs,'marker',{id:'end'+i,markerWidth:7,markerHeight:7,refX:6.7,refY:3.5,orient:'auto'})
    svg(marker,'path',{d:'M0 0L7 3.5L0 7Z',fill:color})
  }
  const world=svg(root,'g'),pins=new Map()
  let nodes=[],edges=[],byId=new Map(),focus,hover,scale=1,x=0,y=0,drag,pinch,manual=false
  const pointers=new Map()
  let lastPinTap
  const captions=svg(root,'g',{class:'captions','pointer-events':'none'})
  function move(){
    world.setAttribute('transform','translate('+x+' '+y+') scale('+scale+')')
    annotate()
  }
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
  const size=()=>[root.clientWidth,root.clientHeight]
  function fit(){
    if(!nodes.length)return
    const [w,h]=size()
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity
    for(const p of nodes){
      l=Math.min(l,p.x-p.w);r=Math.max(r,p.x+p.w)
      t=Math.min(t,p.y-28);b=Math.max(b,p.y+43)
    }
    scale=Math.max(.025,Math.min(1.45,(w-36)/(r-l),(h-134)/(b-t)))
    x=(w-(l+r)*scale)/2;y=(h-(t+b)*scale)/2+9
    manual=false;move()
  }
  function zoom(factor,px=root.clientWidth/2,py=root.clientHeight/2){
    const s=clamp(scale*factor,.025,6)
    x=px-(px-x)*s/scale;y=py-(py-y)*s/scale;scale=s
    manual=true;move()
  }
  function ensure(p){
    if(!p)return
    const [w,h]=size()
    const a=p.x*scale+x,b=p.y*scale+y
    if(a<45 || a>w-45 || b<80 || b>h-60){
      x=w/2-p.x*scale;y=h/2-p.y*scale;move()
    }
  }
  // Compare a few deterministic drawings. Penalize crossings and links through
  // unrelated nodes, and keep isolated siblings near their own subject.
  function cost(){
    let score=0
    const side=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)
    const centers=new Map()
    for(const p of nodes)if(!p.ground){
      const group=centers.get(p.group)||{x:0,y:0,count:0}
      group.x+=p.x;group.y+=p.y;group.count++
      centers.set(p.group,group)
    }
    for(const p of nodes)if(!p.ground){
      const c=centers.get(p.group)
      score+=Math.hypot(p.x-c.x/c.count,p.y-c.y/c.count)*.08
      if(anchors.has(p.id))score+=Math.hypot(p.x-p.homeX,p.y-p.homeY)*.18
    }
    for(const [i,{a,b}] of edges.entries()){
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1
      score+=d*.05
      for(const p of nodes){
        if(p===a||p===b)continue
        const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/(d*d)
        if(t>0&&t<1)score+=Math.max(0,32-Math.abs(side(a,b,p))/d)
      }
      for(let j=0;j<i;j++){
        const {a:c,b:e}=edges[j]
        if(side(a,b,c)*side(a,b,e)<0 && side(c,e,a)*side(c,e,b)<0)score+=65
      }
    }
    const span=k=>Math.max(...nodes.map(p=>p[k]))-Math.min(...nodes.map(p=>p[k]))
    return score+Math.max((span('x')+100)/Math.max(1,root.clientWidth),
      (span('y')+75)/Math.max(1,root.clientHeight-125))*120
  }
  function layout(){
    const tries=nodes.length>=6&&nodes.length<=65&&edges.length<=100&&!pins.size?4:1
    let best=Infinity,positions
    for(let i=0;i<tries;i++){
      simulate(i)
      if(tries===1)break
      const score=cost()
      if(score<best){
        best=score;positions=nodes.map(p=>[p.x,p.y])
      }
    }
    if(positions)nodes.forEach((p,i)=>{[p.x,p.y]=positions[i]})
    // On small maps swap crowded branches without moving the label boxes into one another.
    if(tries>1&&nodes.length<=30&&edges.length<45){
      const clearAt=(p,q)=>nodes.every(n=>n===p||n===q||
        Math.abs(n.x-q.x)>=p.w+n.w+6||Math.abs(n.y-q.y)>=76)
      function swap(p,q){
        const x=p.x,y=p.y
        p.x=q.x;p.y=q.y;q.x=x;q.y=y
      }
      for(let pass=0;pass<2;pass++){
        for(const [i,p] of nodes.entries())for(let j=0;j<i;j++){
          const q=nodes[j]
          if(p.ground!==q.ground||!clearAt(p,q)||!clearAt(q,p))continue
          swap(p,q)
          const score=cost()
          if(score+1<best)best=score
          else swap(p,q)
        }
      }
    }
    routeEdges()
    draw()
    fit()
  }
  function simulate(seed){
    // Stable seeds by group, with separate starting points for each ground.
    const groups=[...new Set(nodes.filter(p=>!p.ground).map(p=>p.group))]
    if(seed>0)for(let i=groups.length-1;i>0;i--){
      const j=Math.floor(Math.abs(Math.sin(seed*23+i*51))*(i+1))%(i+1)
      const tmp=groups[i];groups[i]=groups[j];groups[j]=tmp
    }
    const aspect=clamp(root.clientWidth/Math.max(1,root.clientHeight-90),.65,2.1)
    const unit=Math.sqrt(nodes.length)*55
    for(const [i,p] of nodes.entries()){
      const angle=(groups.indexOf(p.group)+.35)*Math.PI*2/Math.max(1,groups.length)+seed*1.47
      const d=p.ground || groups.length===1?0:unit*.79
      const jitter=unit*(d ? .33:.9)*Math.sqrt((i+1)/nodes.length)
      p.homeX=d*Math.cos(angle)*Math.sqrt(aspect)
      p.homeY=d*Math.sin(angle)/Math.sqrt(aspect)
      p.x=p.homeX+jitter*Math.sin(i*2.4+seed)*Math.sqrt(aspect)
      p.y=p.homeY+jitter*Math.cos(i*2.4+seed)/Math.sqrt(aspect)
      const anchor=anchors.get(p.id)
      if(anchor){
        p.x=p.homeX=anchor.x*1.4
        p.y=p.homeY=anchor.y*1.4
      }
      p.vx=p.vy=0
      if(pins.has(p.id))Object.assign(p,pins.get(p.id))
    }
    for(const p of nodes)if(p.ground && p.near.size && !pins.has(p.id)){
      p.x*=.35;p.y*=.35
      for(const n of p.near){p.x+=n.x/p.near.size;p.y+=n.y/p.near.size}
    }
    // A spatial grid bounds collision checks for large libraries.
    const portrait=aspect<.8
    const steps=nodes.length>160?95:185
    for(let pass=0;pass<steps;pass++){
      const heat=(1-pass/steps)**1.35
      for(const {a,b} of edges){
        const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1
        const f=(len-(a.ground||b.ground?104:142))/len*.063*heat
        a.vx+=dx*f;a.vy+=dy*f;b.vx-=dx*f;b.vy-=dy*f
      }
      const buckets=new Map()
      for(const p of nodes){
        p.vx-=p.x*(portrait ? .075:.009)*heat/aspect;p.vy-=p.y*(portrait ? .001:.009)*heat*aspect
        if(!p.ground&&groups.length>1&&nodes.length<=100){
          const k=(anchors.has(p.id) ? .057 : p.near.size ? .007:.022)*heat
          p.vx+=(p.homeX-p.x)*k;p.vy+=(p.homeY-p.y)*k
        }
        const cx=Math.floor(p.x/280),cy=Math.floor(p.y/280)
        for(let ix=cx-1;ix<=cx+1;ix++)for(let iy=cy-1;iy<=cy+1;iy++){
          const bucket=buckets.get(ix+','+iy)
          if(!bucket)continue
          for(const q of bucket){
            const dx=p.x-q.x,dy=p.y-q.y,len=Math.max(1,Math.hypot(dx,dy))
            const f=(Math.max(0,223-len)*.043-(p.group===q.group&&!p.ground?1.45:0))*heat/len
            let fx=dx*f,fy=dy*f
            const ox=p.w+q.w+10-Math.abs(dx),oy=81-Math.abs(dy)
            if(ox>0 && oy>0){
              const strength=pins.has(p.id)||pins.has(q.id) ? .66:.35
              if(ox<oy*1.35)fx+=(dx<0?-1:1)*ox*strength
              else fy+=(dy<0?-1:1)*oy*strength
            }
            p.vx+=fx;p.vy+=fy;q.vx-=fx;q.vy-=fy
          }
        }
        const key=cx+','+cy
        if(!buckets.has(key))buckets.set(key,[])
        buckets.get(key).push(p)
      }
      for(const p of nodes)if(!pins.has(p.id)){
        p.x+=clamp(p.vx,-24,24);p.y+=clamp(p.vy,-24,24)
        p.vx*=.42;p.vy*=.42
      }
    }
  }
  function routeEdges(){
    // Curve a long link around unrelated dots. Keep the chosen bend during a drag.
    for(const e of edges){
      e.bend=e.base
      if(nodes.length>120)continue
      const {a,b}=e,dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
      if(d<90)continue
      let best=Infinity
      for(const offset of [0,40,-40,78,-78,118,-118]){
        const bend=e.base+offset
        let score=Math.abs(offset)*.075
        for(const p of nodes){
          if(p===a||p===b)continue
          const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/(d*d)
          if(t<.04 || t>.96)continue
          const dist=Math.abs(((p.y-a.y)*dx-(p.x-a.x)*dy)/d-2*t*(1-t)*bend)
          score+=Math.max(0,p.r+13-dist)
        }
        if(score<best){best=score;e.bend=bend}
        if(best===0)break
      }
    }
  }
  function draw(){
    for(const p of nodes)p.el.setAttribute('transform','translate('+p.x+' '+p.y+')')
    for(const {a,b,el,bend} of edges){
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1
      const ux=dx/d,uy=dy/d
      const cx=(a.x+b.x)/2-uy*bend,cy=(a.y+b.y)/2+ux*bend
      function end(p,r){
        const k=r/(Math.hypot(cx-p.x,cy-p.y)||1)
        return (p.x+(cx-p.x)*k)+' '+(p.y+(cy-p.y)*k)
      }
      el.setAttribute('d','M'+end(a,a.r+2)+' Q'+cx+' '+cy+' '+end(b,b.r+5))
    }
  }
  // Label the selected links in screen coordinates. Prefer a gap to covering a title.
  function annotate(){
    captions.replaceChildren()
    const hot=hover||focus
    if(!hot||nodes.length>150)return
    const [w,h]=size()
    const boxes=nodes.map(p=>[x+p.x*scale,y+(p.y+7)*scale,p.w*scale,34*scale])
    for(const e of edges){
      const onPath=route&&!hover&&Math.abs(route.get(e.a)-route.get(e.b))===1
      if(e.kind.endsWith('_hint'))continue
      if((!onPath && hot!==e.a && hot!==e.b) || e.kind==='uses')continue
      if(route&&!hover&&!onPath)continue
      const radius=Array.from(e.name).reduce((s,c)=>s+(c.charCodeAt(0)>255?6:3.6),6)
      const len=e.el.getTotalLength()
      for(const frac of [.52,.38,.66,.25,.78]){
        const pos=e.el.getPointAtLength(len*frac)
        const u=pos.x*scale+x,v=pos.y*scale+y
        if(u<radius||u>w-radius||v<70||v>h-50||
          boxes.some(([a,b,rx,ry])=>Math.abs(a-u)<rx+radius&&Math.abs(b-v)<ry+11))continue
        boxes.push([u,v,radius,11])
        svg(captions,'rect',{x:u-radius,y:v-10,width:2*radius,height:20,rx:6})
        svg(captions,'text',{x:u,y:v+4,'text-anchor':'middle'},e.name)
        break
      }
    }
  }
  let route
  function trace(start,finish){
    const first=byId.get(start),last=byId.get(finish)
    route=null
    if(!first||!last||first===last){highlight();return []}
    // Walk links in either direction, keeping the original arrows in the drawing.
    const prev=new Map([[first,null]])
    for(const p of prev.keys()){
      if(p===last)break
      for(const n of p.near)if(!prev.has(n))prev.set(n,p)
    }
    const path=[]
    if(prev.has(last)){
      for(let p=last;p;p=prev.get(p))path.unshift(p)
      route=new Map(path.map((p,i)=>[p,i]))
    }
    highlight()
    return path.map(p=>p.id)
  }
  function highlight(){
    const hot=hover||focus
    for(const p of nodes){
      const tracing=route&&!hover
      p.el.classList.toggle('active',tracing?route.has(p):p===focus||p===hover)
      p.el.classList.toggle('fade',tracing?!route.has(p):!!hot && p!==hot && !hot.near.has(p))
      p.el.classList.toggle('pinned',pins.has(p.id))
      p.el.setAttribute('aria-pressed',p===focus)
    }
    for(const e of edges){
      const active=route&&!hover?Math.abs(route.get(e.a)-route.get(e.b))===1:hot===e.a||hot===e.b
      e.el.classList.toggle('lit',active)
      e.el.classList.toggle('fade',!!hot&&!active)
      if(!e.kind.endsWith('_hint'))e.el.setAttribute('marker-end','url(#end'+(active?1:e.kind==='uses'?2:0)+')')
    }
    annotate()
  }
  function tooltip(e,text){
    tip.textContent=text;tip.hidden=false
    const box=root.getBoundingClientRect()
    tip.style.left=clamp(e.clientX-box.left+15,5,box.width-tip.offsetWidth-6)+'px'
    tip.style.top=clamp(e.clientY-box.top+15,4,box.height-tip.offsetHeight-6)+'px'
  }
  function clear(){tip.hidden=true;hover=null;highlight()}
  let anchors=new Map()
  function show(items,links,selected){
    clearTimeout(lastPinTap?.timer);lastPinTap=null
    route=null;world.replaceChildren()
    if(!items.some(n=>n.ground))anchors.clear()
    else if(!nodes.some(n=>n.ground))anchors=new Map(nodes.map(p=>[p.id,{x:p.x,y:p.y}]))
    nodes=items.map(n=>({...n,near:new Set()}))
    byId=new Map(nodes.map(p=>[p.id,p]))
    edges=[]
    const pairs=new Map()
    for(const link of links){
      const a=byId.get(link.from),b=byId.get(link.to)
      if(!a||!b||a===b)continue
      a.near.add(b);b.near.add(a)
      const key=JSON.stringify([a.id,b.id].sort())
      if(!pairs.has(key))pairs.set(key,[])
      const el=svg(world,'path',{class:'edge '+link.style,fill:'none'})
      el.onpointermove=e=>{if(!drag)tooltip(e,link.description)}
      el.onpointerleave=()=>tip.hidden=true
      const edge={a,b,el,kind:link.kind,name:link.name}
      edges.push(edge);pairs.get(key).push(edge)
    }
    for(const group of pairs.values())group.forEach((e,i)=>{
      e.base=(i-(group.length-1)/2)*34*(e.a===group[0].a?1:-1)
    })
    for(const p of nodes){
      const r=p.r=p.ground?9:Math.min(18,10+1.5*p.near.size)
      const g=p.el=svg(world,'g',{class:'node'+(p.ground?' premise':'')+(p.pending?' pending':''),
        role:'button',tabindex:0,'aria-label':p.description,'data-id':p.id})
      g.style.setProperty('--tone',p.color)
      svg(g,'circle',{r:r+7,class:'ring'})
      if(p.ground)svg(g,'rect',{x:-7,y:-7,width:14,height:14,rx:3,transform:'rotate(45)',class:'dot'})
      else svg(g,'circle',{r,class:'dot'})
      if(p.pending)svg(g,'text',{class:'question',y:5},'?')
      svg(g,'circle',{cx:r+3,cy:-r-1,r:3.6,class:'pin'})
      const hit=svg(g,'rect',{fill:'transparent',y:14,height:29})
      const text=svg(g,'text',{class:'name',y:r+19},p.title)
      p.measure=()=>{
        p.w=Math.max(30,text.getComputedTextLength()/2+5)
        hit.setAttribute('x',-p.w);hit.setAttribute('width',2*p.w)
      }
      g.onpointermove=e=>{
        if(drag||e.pointerType==='touch')return
        if(hover!==p){hover=p;highlight()}
        tooltip(e,describe(p.id))
      }
      g.onpointerleave=clear
      g.onkeydown=e=>{
        if(['Enter',' '].includes(e.key)){e.preventDefault();choose(p.id)}
        if(e.key==='Delete'){pins.delete(p.id);layout();highlight()}
      }
      g.onfocus=()=>ensure(p)

    }
    for(const p of nodes)p.measure()
    focus=byId.get(selected);hover=null;layout();clear()
  }
  root.onwheel=e=>{
    e.preventDefault()
    const box=root.getBoundingClientRect()
    zoom(Math.exp(-clamp(e.deltaY,-160,160)*.002),e.clientX-box.left,e.clientY-box.top)
    tip.hidden=true
  }
  const distance=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)||1}
  root.onpointerdown=e=>{
    if(e.button!==0)return
    root.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    clear()
    if(pointers.size>1){pinch=distance();drag=null;return}
    const p=byId.get(e.target.closest('.node')?.dataset.id)

    drag={p,sx:e.clientX,sy:e.clientY,x:p?p.x:x,y:p?p.y:y}
  }
  root.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(pointers.size===2){
      const [a,b]=pointers.values(),box=root.getBoundingClientRect(),d=distance()
      zoom(d/pinch,(a.x+b.x)/2-box.left,(a.y+b.y)/2-box.top);pinch=d
      return
    }
    if(!drag)return
    const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy
    if(!drag.moved && Math.hypot(dx,dy)<5)return
    drag.moved=true
    const p=drag.p
    if(p){
      if(world.lastChild!==p.el)world.append(p.el)
      p.x=drag.x+dx/scale;p.y=drag.y+dy/scale
      pins.set(p.id,{x:p.x,y:p.y});p.el.classList.add('pinned');draw();captions.replaceChildren()
    }else{x=drag.x+dx;y=drag.y+dy;manual=true;move()}
  }
  root.onpointerup=root.onpointercancel=root.onlostpointercapture=e=>{
    if(!pointers.delete(e.pointerId))return
    const last=drag;drag=null
    if(last?.moved)annotate()
    if(last&&!last.moved&&e.type==='pointerup'){
      const id=last.p?.id
      if(pins.has(id)){
        if(lastPinTap?.id===id && e.timeStamp-lastPinTap.time<430){
          clearTimeout(lastPinTap.timer);lastPinTap=null
          pins.delete(id);layout();highlight()
          return
        }
        clearTimeout(lastPinTap?.timer)
        lastPinTap={id,time:e.timeStamp,timer:setTimeout(()=>choose(id),430)}
      }else choose(id)
    }
  }
  new ResizeObserver(()=>manual?ensure(focus):fit()).observe(root)
  return {show,fit,zoom,trace,reset(){pins.clear();layout();highlight()},
    select(id){focus=byId.get(id);clear();ensure(focus)},
    mark(matches){for(const p of nodes)p.el.classList.toggle('hit',matches.has(p.id))}}
}
