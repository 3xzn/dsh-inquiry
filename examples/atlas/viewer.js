(() => {
  const $=id=>document.getElementById(id)
  const data=JSON.parse($('data').textContent)
  const {questions,grounds,relations:recorded,hints=[]}=data
  const editorial=data.editorial
  let curated=!!editorial
  const edit=n=>curated?editorial.nodes[n.id]:undefined
  const pair=e=>JSON.stringify([e.from,e.to].sort())
  const interpreted=new Set(editorial?.links.map(pair))
  let relations=recorded,auto=true,showHints=true,shared=false
  const nodes=new Map([...questions,...grounds].map(n=>[n.id,n]))
  const uses=new Map(grounds.map(g=>[g.id,[]]))
  for(const q of questions) for(const l of q.lines) for(const g of l.grounds)
    uses.get(g.id)?.push({q,l,g})
  let en=data.lang?data.lang==='en':!navigator.language.startsWith('zh')
  const t=(zh,eng)=>en?eng:zh
  const kinds={follows:'追问',refines:'细化',contrasts_with:'对照',depends_on:'依赖',
    subsumes:'收编',supersedes:'修订',via_answer:'追问同一回答，疑问待核对',
    confirmed:'本人理解',rejected:'本人不理解',proposed:'未确认',open:'未决',
    refuted:'已反驳',superseded:'已取代',active:'在用',he_asked:'本人发问',reconstructed:'候选，待核对'}
  const label=k=>k==='agent_hint'?t('Agent 编注','Agent interpretation'):k==='object_hint'?t('语境提到先前对象 · 候选','Object mentioned · candidate')
    :k==='session_hint'?t('同会话近时同标签 · 候选','Nearby, same tag · candidate')
    :k==='context_hint'?t('同会话语境 · 候选','Context · candidate')
    :k==='via_answer'?t(kinds[k],'Via reply · verify question')
    :!en && Object.hasOwn(kinds,k)?kinds[k]:String(k||'—').replaceAll('_',' ')
  const caption=n=>n.lines?n.tags.join(' · ')||t('疑问','Question'):t('根据','Ground')+' · '+uses.get(n.id).length
  const lookup=id=>nodes.get(id)
  let origin,focus,local=false,layer=!relations.some(e=>e.from!==e.to)&&grounds.length>0,dark=false,visible=[],links=[]
  const palette=['#4173e6','#8960d8','#149b82','#dc8650','#ce537e','#258cb2','#77863b','#627189','#aa7144','#337681']
  const group=q=>edit(q)?.topic||(auto&&(en?q.groupEn||q.group:q.group))||q.tags[0]||''
  const groups=new Map(),hidden=new Set()
  function regroup(){
    groups.clear()
    for(const q of questions){
      const name=group(q)
      if(!groups.has(name))groups.set(name,{color:palette[groups.size%palette.length],count:0})
      groups.get(name).count++
    }
  }
  const color=n=>n.lines?groups.get(group(n)).color:['refuted','superseded'].includes(n.status)?'#cd4f49':'#d69629'
  const short=n=>{
    const text=(edit(n)?.title||n.title||n.text).replace(/\s+/g,' ').trim()
    let w=0,s=''
    for(const c of text){w+=c.codePointAt(0)>255?2:1;if(w>(n.lines?25:17))return n.lines?Array.from(s).slice(0,-2).join('')+'…'+Array.from(text).slice(-2).join(''):s+'…';s+=c}
    return s
  }
  const map=atlasMap($('net'),id=>id?choose(lookup(id)):close(),id=>{
    const n=lookup(id)
    return caption(n)+' · '+label(n.lines?n.source:n.status)+'\n'+n.text
  })
  const pressed=(id,value)=>$(id).setAttribute('aria-pressed',value)
  const set=(id,value)=>$(id).textContent=value
  const showMenu=v=>document.body.classList.toggle('menu',v)
  const usage=grounds.flatMap(n=>uses.get(n.id).map(({q,l,g})=>({
    from:q.id,to:n.id,kind:'uses',note:[l.id,g.note].filter(Boolean).join(' · ')})))
  function updateURL(){
    if(data.embedded){
      const ids=focus?.lines?.map(l=>l.id)??[]
      if(focus?.lines&&!ids.length)ids.push(focus.id)
      parent.postMessage({type:'inquiry-atlas-focus',ids},'*')
      return
    }
    const url=location.href.split('#')[0]+(focus?'#'+encodeURIComponent(focus.id):'')
    try{window.history.replaceState(null,'',url)}catch{}
    return url
  }
  function close(){
    if(!focus)return
    const wasLocal=local
    focus=null;local=false;history.length=0
    updateURL();render(wasLocal)
  }
  function choose(n,push=true){
    if(!n)return
    if(n!==focus && focus && push)history.push(focus)
    const rebuild=local||!visible.includes(n)
    focus=n
    if(n.lines)hidden.delete(group(n))
    else{
      layer=true
      if(!isShared(n))shared=false
      for(const {q} of uses.get(n.id))hidden.delete(group(q))
    }
    showMenu(false);updateURL();render(rebuild)
  }
  const history=[]
  function el(parent,tag,text,cls) {
    const e=document.createElement(tag)
    if(text!=null)e.textContent=text
    if(cls)e.className=cls
    parent.append(e)
    return e
  }
  function jump(parent,n,prefix,cls){
    const b=el(parent,'button',null,cls)
    el(b,'small',prefix)
    el(b,'span',n.text)
    b.onclick=()=>choose(n)
    return b
  }
  function related(n){
    const items=new Map()
    function add(id,why){
      if(id!==n.id && nodes.has(id) && !items.has(id))items.set(id,why)
    }
    if(!n.lines){
      for(const {q} of uses.get(n.id))add(q.id,t('引用','Uses'))
    } else {
      for(const l of n.lines) for(const g of l.grounds)add(g.id,t('根据','Ground'))
      for(const r of relations){
        if(r.from===n.id)add(r.to,'→ '+label(r.kind))
        if(r.to===n.id)add(r.from,'← '+label(r.kind))
      }
      for(const l of n.lines)for(const g of l.grounds)
        for(const {q} of uses.get(g.id)||[])add(q.id,t('共用根据','Shared ground'))
    }
    return [...items].map(([id,why])=>[lookup(id),why])
  }
  const modes=()=>[t('全部疑问','Questions'),t('没有解释记录','No recorded line'),t('待复核','Revisit'),t('共用根据','Shared grounds'),t('全部根据','All grounds')]
  const revisit=q=>q.open || q.source==='reconstructed' || q.lines.some(l=>l.open || ['open','rejected'].includes(l.status) ||
    l.grounds.some(g=>['refuted','superseded'].includes(lookup(g.id)?.status)))
  function results(){
    const mode=Number($('mode').value)
    const root=[questions,questions.filter(q=>!q.lines.length),questions.filter(revisit),
      grounds.filter(g=>new Set(uses.get(g.id).map(x=>x.q.id)).size>1),grounds][mode]
    const terms=$('search').value.toLowerCase().trim().split(/\s+/)
    return root.filter(n=>{
      const s=[edit(n)?.title,edit(n)?.topic,n.text,n.title,n.object,n.group,n.groupEn,n.id,n.quote,n.intent,n.open,n.source,...(n.tags||[]),
        ...(n.lines||[]).flatMap(l=>[l.id,l.answer,l.result,l.reason,l.open,...l.grounds.map(g=>lookup(g.id)?.text)])].join(' ').toLowerCase()
      return terms.every(word=>s.includes(word))
    })
  }
  function list(){
    const box=$('list'),active=$('search').value.trim()||+$('mode').value
    box.replaceChildren();box.hidden=!active
    const hits=new Set()
    if(active){
      const matches=results()
      el(box,'small',matches.length+t(' 条结果',' matches'))
      for(const n of matches){
        hits.add(n.id)
        const b=jump(box,n,caption(n))
        b.setAttribute('aria-pressed',n===focus)
        b.style.setProperty('--tone',color(n))
      }
    }
    map.mark(hits)
  }
  const isShared=g=>new Set(uses.get(g.id).map(u=>u.q.id)).size>1
  function project(){
    let roots=questions.filter(q=>!hidden.has(group(q)))
    if(local && focus){
      const keep=new Set([focus.id])
      const touch=e=>{
        if(e.from===focus.id)keep.add(e.to)
        if(e.to===focus.id)keep.add(e.from)
      }
      relations.forEach(touch)
      if(focus.lines && layer){
        for(const l of focus.lines)for(const g of l.grounds)
          for(const {q} of uses.get(g.id))keep.add(q.id)
      }else if(!focus.lines)usage.forEach(touch)
      roots=roots.filter(n=>keep.has(n.id))
    }
    visible=[...roots]
    const ids=new Set(roots.map(q=>q.id))
    if(layer)for(const g of grounds){
      if(shared&&!isShared(g))continue
      if(uses.get(g.id).some(({q})=>ids.has(q.id)) && (!local||focus?.lines||focus===g)){
        ids.add(g.id);visible.push(g)
      }
    }
    links=(layer?relations.concat(usage):relations).filter(e=>ids.has(e.from)&&ids.has(e.to)&&e.from!==e.to)
    const items=visible.map(n=>({id:n.id,group:n.lines?group(n):null,ground:!n.lines,
      pending:n.source==='reconstructed'||n.lines?.length===0,
      description:caption(n)+' · '+n.text,title:short(n),color:color(n)}))
    const seen=new Set()
    const paths=[]
    for(const e of links){
      const key=JSON.stringify([e.from,e.to,e.kind])
      if(seen.has(key))continue
      seen.add(key)
      const name=e.kind==='uses'?t('引用','Uses'):label(e.kind)
      paths.push({...e,name:e.kind==='via_answer'?t('待核对','Verify'):name.replaceAll('_',' '),description:short(lookup(e.from))+(e.kind.endsWith('_hint')?' ⋯ ':' → ')+short(lookup(e.to))+'\n'+name+(e.note?' · '+e.note:''),
        style:e.kind==='agent_hint'?'editorial':e.kind.endsWith('_hint')?'clue':e.kind==='uses'?'use':e.kind==='via_answer'?'via':e.kind==='follows'?'direct':'lineLink'})
    }
    map.show(items,paths,focus?.id)
    $('empty').hidden=!!visible.length
    set('empty',t('没有可见分组，点击「全选」恢复。','No groups visible. Choose All to restore.'))
    return roots.length
  }
  function details(){
    const box=$('details'),n=focus
    box.replaceChildren()
    el(box,'small',caption(n))
    el(box,'h1',n.text)
    if(n.object)el(box,'small',n.object)
    const notes=relations.filter(e=>e.kind==='agent_hint'&&(e.from===n.id||e.to===n.id))
    if(edit(n)||notes.length){
      const note=el(box,'div',null,'editorNote')
      el(note,'b',[label('agent_hint'),edit(n)?.topic,edit(n)?.title].filter(Boolean).join(' · '))
      for(const e of notes){
        const other=lookup(e.from===n.id?e.to:e.from)
        const link=jump(note,other,short(other))
        link.lastChild.textContent=e.note
      }
    }
    const toggle=el(box,'button',local?t('↗ 展开全图','↗ Overview'):t('◎ 只看相邻节点','◎ Neighborhood'),'nearby')
    toggle.onclick=()=>{origin=null;local=!local;render()}
    const path=el(box,'button',origin?t('结束寻路','End route'):t('从这里找路径','Trace from here'),'nearby')
    path.id='trace'
    path.onclick=()=>{origin=origin?null:n;local=false;render()}
    if(origin){
      const route=el(box,'div',null,'route')
      const ids=map.trace(origin.id,n.id)
      el(route,'b',short(origin)+(origin===n?'':' → '+short(n)))
      if(origin===n)el(route,'small',t('点击另一个节点或搜索终点。','Click or search for a destination.'))
      else if(!ids.length)el(route,'small',t('当前图中不连通。试试打开根据层或恢复分组。','No visible path. Try enabling grounds or restoring groups.'))
      else{
        el(route,'small',(ids.length-1)+t(' 步 · 最短连接，箭头保留原方向',' steps · Shortest connection, original arrows'))
        for(let i=1;i<ids.length;i++){
          const a=ids[i-1],b=ids[i]
          const e=links.find(e=>e.from===a&&e.to===b||e.from===b&&e.to===a)
          const kind=e.kind==='uses'?t('引用','Uses'):label(e.kind)
          el(route,'div',short(lookup(a))+(e.kind.endsWith('_hint')?' ⋯ ':a===e.from?' → ':' ← ')+short(lookup(b))+' · '+kind)
        }
      }
    }
    el(box,'small',n.id+' · '+label(n.lines?n.source:n.status))
    const field=(p,key,value,cls)=>{
      if(value){el(p,'small',key);el(p,'p',value,cls)}
    }
    if(n.lines && n.lines.length>1)el(box,'p',n.lines.length+t(' 条解释 · 比较它们各自的根据和缺口',' lines · Compare support and open issues'),'summary')
    if(!n.lines){
      field(box,t('出处','Source'),n.source)
      el(box,'h2',t('如果这个根据不再成立呢？','What if this ground fails?'))
      el(box,'p',t('逐条核对下列解释。共用前提不意味着结论一定同时失效。','Check each use. Conclusions may have independent support.'))
      for(const {q,l,g} of uses.get(n.id)){
        jump(box,q,label(l.status)+' · '+l.id)
        field(box,t('用在何处','How it is used'),g.note||l.reason)
      }
      return
    }
    if(n.quote && n.quote!==n.text)el(box,'blockquote',n.quote)
    field(box,t('意向','Intent'),n.intent)
    field(box,t('未决','Open'),n.open,'warn')
    if(!n.lines.length)el(box,'p',t('暂无解释记录。要问清哪一点？','No recorded line. What needs clarifying?'))
    for(const l of n.lines){
      const p=el(box,'div',null,'line')
      el(p,'small',label(l.status)+' · '+l.id)
      for(const g of l.grounds){
        const ground=lookup(g.id)
        const b=jump(p,ground,t('根据','Ground')+' · '+label(ground.status)+' · '+uses.get(g.id).length+t(' 次引用',' uses'),'premise')
        if(['refuted','superseded'].includes(ground.status))b.classList.add('warn')
        if(g.note)el(p,'p',g.note)
      }
      field(p,t('连接','Reasoning'),l.reason)
      field(p,t('结果','Result'),l.result)
      field(p,t('未决','Open'),l.open,'warn')
      el(p,'small',t('回答编号 ','Reply ID ')+l.answer)
    }
    const relatedLinks=relations.filter(r=>r.kind!=='agent_hint'&&[r.from,r.to].includes(n.id))
    if(relatedLinks.length)el(box,'h2',t('关系与出处','Relations and sources'))
    for(const r of relatedLinks){
      jump(box,lookup(n.id===r.from?r.to:r.from),(r.kind.endsWith('_hint')?'⋯ ':n.id===r.from?'→ ':'← ')+label(r.kind))
      el(box,'small',[r.fromLine,r.toLine,r.note].filter(Boolean).join(' · '))
    }
    const relatedQ=related(n).filter(([q,k])=>q.lines && k===t('共用根据','Shared ground'))
    if(relatedQ.length)el(box,'h2',t('共用根据的其他疑问','Other questions sharing grounds'))
    for(const [q,k] of relatedQ)jump(box,q,k)
  }
  function toggleGroup(name){
    if(hidden.has(name))hidden.delete(name)
    else hidden.add(name)
    if(focus&&(focus.lines?hidden.has(group(focus)):uses.get(focus.id).every(({q})=>hidden.has(group(q))))){
      focus=null;local=false;history.length=0;updateURL()
    }
    render()
  }
  function render(rebuild=true){
    document.documentElement.lang=en?'en':'zh'
    const visibleHints=curated?hints.filter(e=>!interpreted.has(pair(e))):hints
    relations=recorded.concat(curated?editorial.links:[],showHints?visibleHints:[])
    regroup()
    atlasSidebar({$,t,el,set,modes,pressed,data,questions,recorded,grounds,hints:visibleHints,showHints,curated,
      groups,hidden,usage,uses,group,auto,layer,shared,local,focus,toggleGroup})
    $('drawer').hidden=!focus
    if(rebuild)project()
    else map.select(focus?.id)
    if(local||!focus||!visible.includes(origin))origin=null
    if(focus){details();$('details').scrollTop=0}
    else map.trace()
    list()
    set('status',(local?t('局部','Local'):t('全图','Overview'))+' · '+visible.filter(n=>n.lines).length+t(' 个疑问',' questions')+
      (layer?' · '+visible.filter(n=>!n.lines).length+t(' 个根据',' grounds'):''))
    set('fit',t('适应','Fit'));set('lang',en?'中文':'EN')
    set('reset',t('↺ 重置','↺ Reset'));set('theme',dark?'☀':'◐')
    set('back',t('← 返回','← Back'));$('back').disabled=!history.length
    $('copy').hidden=!!data.embedded
    set('copy',t('复制链接','Copy link'))
    for(const [id,zh,english] of [['menu','导航','Menu'],['dismiss','收起导航','Hide menu'],['close','关闭详情','Close details'],['theme','明暗切换','Toggle theme'],['minus','缩小','Zoom out'],['plus','放大','Zoom in'],['net','关系图谱','Graph']]){
      $(id).setAttribute('aria-label',t(zh,english));$(id).setAttribute('title',t(zh,english))
    }
    set('hint',matchMedia('(max-width:720px)').matches?t('点节点查看 · 双指缩放 · 拖动平移','Tap a node · Pinch to zoom · Drag to pan'):
      t('拖动节点固定 · 双击释放 · 滚轮缩放 · 拖动空白平移 · Esc 退出','Drag to pin · Double-click to release · Scroll to zoom · Drag canvas to pan · Esc to close'))
  }
  $('editorial').onclick=()=>{curated=!curated;hidden.clear();render()}
  $('hints').onclick=()=>{showHints=!showHints;render()}
  $('basis').onchange=()=>{auto=$('basis').value==='1';hidden.clear();render()}
  $('lang').onclick=()=>{
    const keep=questions.filter(q=>hidden.has(group(q)))
    en=!en;hidden.clear()
    keep.forEach(q=>hidden.add(group(q)))
    render()
  }
  $('shared').onclick=()=>{
    shared=!shared
    if(shared && focus && !focus.lines && !isShared(focus)){
      focus=null;local=false;history.length=0;updateURL()
    }
    render()
  }
  $('ground').onclick=()=>{
    layer=!layer
    shared=false
    if(!layer&&focus&&!focus.lines){
      focus=history.slice().reverse().find(n=>n.lines&&!hidden.has(group(n)))
      history.length=0
      if(!focus)local=false
      updateURL()
    }
    render()
  }
  $('global').onclick=()=>{local=false;render()}
  $('local').onclick=()=>{local=true;render()}
  $('all').onclick=()=>{hidden.clear();render()}
  $('back').onclick=()=>choose(history.pop(),false)
  $('close').onclick=close
  $('copy').onclick=async()=>{
    const url=updateURL()
    try{await navigator.clipboard.writeText(url);set('copy',t('已复制','Copied'))}
    catch{window.prompt(t('复制本地链接','Copy local link'),url)}
  }
  $('theme').onclick=()=>{dark=!dark;document.body.classList.toggle('dark',dark);set('theme',dark?'☀':'◐')}
  $('fit').onclick=map.fit;$('reset').onclick=map.reset
  $('plus').onclick=()=>map.zoom(1.25);$('minus').onclick=()=>map.zoom(.8)
  $('plot').addEventListener('pointerdown',e=>{
    if(document.body.classList.contains('menu') && matchMedia('(max-width:1100px)').matches){
      showMenu(false);e.stopPropagation()
    }
  },true)
  $('menu').onclick=()=>showMenu(true);$('dismiss').onclick=()=>showMenu(false)
  $('search').oninput=list
  $('mode').onchange=list
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(e.key==='Escape'){
      if(e.target===$('search')&&e.target.value){e.target.value='';list()}
      else if(document.body.classList.contains('menu'))showMenu(false)
      else close()
    }
    if(e.target===$('search')){
      if(e.key==='Enter'&&!e.isComposing)$('list').querySelector('button')?.click()
      return
    }
    if(e.key==='/'){e.preventDefault();showMenu(matchMedia('(max-width:1100px)').matches);$('search').focus()}
    if(e.key==='+'||e.key==='=')map.zoom(1.25)
    if(e.key==='-')map.zoom(.8)
    if(e.key==='0')map.fit()
  })
  function restore(){
    let n
    try{n=lookup(decodeURIComponent(location.hash.slice(1)))}catch{}
    if(n)choose(n);else if(focus)close();else render()
  }
  window.addEventListener('hashchange',restore)
  restore()
})()
