(() => {
  const $=id=>document.getElementById(id)
  const data=JSON.parse($('data').textContent)
  const {questions,grounds,relations}=data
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
  const label=k=>k==='via_answer'?t(kinds[k],'Via reply · verify question'):(!en && Object.hasOwn(kinds,k)?kinds[k]:k||'—')
  const caption=n=>n.lines?n.tags.join(' · ')||t('疑问','Question'):t('根据','Ground')+' · '+uses.get(n.id).length
  const lookup=id=>nodes.get(id)
  let focus=questions[0], page=0, layer=true
  const history=[]
  function el(parent,tag,text,cls) {
    const e=document.createElement(tag)
    if(text!=null)e.textContent=text
    if(cls)e.className=cls
    parent.append(e)
    return e
  }
  function choose(n,push=true) {
    if(n!==focus && push)history.push(focus)
    focus=n;page=0
    if(!n.lines)layer=true
    render()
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
      if(layer) for(const l of n.lines) for(const g of l.grounds)add(g.id,t('根据','Ground'))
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
      const s=[n.text,n.id,n.quote,n.intent,n.open,n.source,...(n.tags||[]),
        ...(n.lines||[]).flatMap(l=>[l.id,l.result,l.reason,l.open,...l.grounds.map(g=>lookup(g.id)?.text)])].join(' ').toLowerCase()
      return terms.every(word=>s.includes(word))
    })
  }
  function list(){
    const box=$('list'),matches=results()
    box.replaceChildren()
    for(const n of matches){
      const b=jump(box,n,caption(n))
      b.setAttribute('aria-pressed',n===focus)
    }
    if(!matches.length)el(box,'small',t('没有匹配项，清除筛选再试。','No matches. Clear filters to retry.'))
  }
  function svg(parent,tag,attrs,text){
    const e=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v)
    if(text)e.textContent=text
    parent.append(e);return e
  }
  function clip(text,max){
    let s='',w=0
    for(const c of text){w+=c.codePointAt(0)>255?2:1;if(w>max)return s+'…';s+=c}
    return s
  }
  function net(){
    const root=$('net'),items=related(focus)
    root.replaceChildren()
    const pages=Math.max(1,Math.ceil(items.length/6))
    $('next').textContent=t('邻居 ','Neighbors ')+(page+1)+'/'+pages
    $('next').disabled=pages===1
    $('next').onclick=()=>{page=(page+1)%pages;net()}
    const shown=items.slice(page*6,page*6+6)
    const pos=[[300,60],[500,154],[500,346],[300,440],[100,346],[100,154]]
    const points=shown.map((pair,i)=>pos[Math.round(i*6/shown.length)])
    for(let i=0;i<shown.length;i++){
      const [x,y]=points[i],q=shown[i][0].lines
      svg(root,'path',{d:'M300 250 Q'+(300+(x-300)*.65+20)+' '+((y+250)/2)+' '+x+' '+y,
        stroke:q?'#7eaba2':'#ce9369','stroke-width':2,'stroke-dasharray':q?'':'6 4',fill:'none'})
    }
    function node(n,x,y,why,center){
      const col=n.lines?'#155d54':'#974e24'
      const g=svg(root,'g',{transform:'translate('+x+' '+y+')',role:'button',tabindex:0,'aria-label':why+' '+n.text})
      svg(g,'title',{},n.text)
      svg(g,'rect',{x:-94,y:-44,width:188,height:88,rx:15,fill:center?col:n.lines?'#fffefa':'#fff4e9',stroke:col})
      const attr={'text-anchor':'middle',fill:center?'white':col,'font-size':16}
      svg(g,'text',{...attr,y:-19,'font-size':14},clip(why,18))
      const width=matchMedia('(max-width:760px)').matches?14:19
      const first=clip(n.text,width).replace(/…$/,'')
      svg(g,'text',{...attr,y:6,'font-weight':600},first)
      svg(g,'text',{...attr,y:27},clip(n.text.slice(first.length),width-1))
      g.onclick=()=>{if(!center)choose(n);else $('details').scrollIntoView({block:'nearest'})}
      g.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();g.onclick();root.querySelector('g:last-child')?.focus()}}
    }
    shown.forEach(([n,why],i)=>node(n,...points[i],why,false))
    node(focus,300,250,caption(focus),true)
    $('hint').textContent=items.length?t('点击邻居继续探索，点中心看详情。绿色为疑问，橙色为根据。','Explore a neighbor or select the center for details. Green questions · amber grounds.')
      :t('当前范围内没有可显示的邻居。','No visible neighbors in this selection.')
  }
  function details(){
    const box=$('details'),n=focus
    box.replaceChildren()
    el(box,'small',caption(n))
    el(box,'h1',n.text)
    el(box,'small',n.id+' · '+label(n.lines?n.source:n.status))
    const field=(p,key,value,cls)=>{
      if(value){el(p,'small',key);el(p,'p',value,cls)}
    }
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
        jump(p,ground,t('根据','Ground')+' · '+label(ground.status)+' · '+uses.get(g.id).length,'premise')
        if(g.note)el(p,'p',g.note)
      }
      field(p,t('连接','Reasoning'),l.reason)
      field(p,t('结果','Result'),l.result)
      field(p,t('未决','Open'),l.open,'warn')
      el(p,'small',t('回答编号 ','Reply ID ')+l.answer)
    }
    const links=relations.filter(r=>[r.from,r.to].includes(n.id))
    if(links.length)el(box,'h2',t('关系与出处','Relations and sources'))
    for(const r of links){
      jump(box,lookup(n.id===r.from?r.to:r.from),(n.id===r.from?'→ ':'← ')+label(r.kind))
      el(box,'small',[r.fromLine,r.toLine,r.note].filter(Boolean).join(' · '))
    }
    const relatedQ=related(n).filter(([q,k])=>q.lines && k===t('共用根据','Shared ground'))
    for(const [q,k] of relatedQ)jump(box,q,k)
  }
  function render(){
    document.documentElement.lang=en?'en':'zh'
    $('lang').textContent=t('English','中文')
    $('count').textContent=(data.sample?t('虚构示例','Sample'):t('离线快照','Snapshot'))+' · '+
      questions.length+t(' 个疑问',' questions')+' · '+grounds.length+t(' 个根据',' grounds')+(data.more?t(' · 部分结果',' · partial'):'')
    $('back').textContent=t('← 返回','← Back')
    $('back').disabled=!history.length
    $('ground').textContent=t('根据层','Grounds')
    $('ground').setAttribute('aria-pressed',layer)
    $('ground').disabled=!focus.lines
    $('search').placeholder=t('搜索疑问、根据、标签','Search questions, grounds, tags')
    $('search').setAttribute('aria-label',$('search').placeholder)
    $('mode').setAttribute('aria-label',t('筛选列表','Filter list'))
    const mode=$('mode').value||0
    $('mode').replaceChildren(...modes().map((s,i)=>new Option(s,i)))
    $('mode').value=mode
    list();net();details()
    $('details').scrollTop=0
  }
  $('lang').onclick=()=>{en=!en;render()}
  $('ground').onclick=()=>{layer=!layer;page=0;render()}
  $('back').onclick=()=>choose(history.pop(),false)
  $('search').oninput=list
  $('mode').onchange=()=>{list();const first=results()[0];if(first)choose(first)}
  matchMedia('(max-width:760px)').addEventListener('change',net)
  render()
})()
