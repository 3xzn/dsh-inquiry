// Controls for an existing snapshot. Keep group state in the viewer.
function atlasSidebar({$,t,el,set,modes,pressed,data,questions,recorded,grounds,hints,showHints,curated,
  groups,hidden,usage,uses,group,auto,layer,shared,local,focus,toggleGroup}) {
    set('brand',t('问学','Inquiry')+' · Atlas')
    set('count',(data.sample?t('虚构示例','Sample'):t('只读快照','Read-only'))+
      (data.title?' · '+data.title:'')+(data.more?t(' · 部分结果',' · partial'):''))
    document.title=$('brand').textContent+' | '+$('count').textContent
    $('stats').replaceChildren()
    for(const [num,text] of [[questions.length,t('疑问','Questions')],[recorded.length,t('记录关系','Recorded')],[grounds.length,t('根据','Grounds')]]){
      const cell=el($('stats'),'div')
      el(cell,'b',num);el(cell,'small',text)
    }
    set('find',t('检索','Search'))
    $('search').placeholder=t('疑问、原话、标签、根据   /','Question, quote, tag, ground   /')
    $('search').setAttribute('aria-label',$('search').placeholder)
    $('mode').setAttribute('aria-label',t('筛选列表','Filter list'))
    const mode=$('mode').value||0
    $('mode').replaceChildren(...modes().map((s,i)=>new Option(s,i)))
    $('mode').value=mode
    const basis=$('basis')
    $('editorial').hidden=!data.editorial
    if(data.editorial){
      set('editorial',(curated?'✓ ':'')+t('Agent 编注','Agent interpretation')+' · '+data.editorial.links.length+t(' 条关联',' links'))
      pressed('editorial',curated)
    }
    basis.hidden=curated||!questions.some(q=>q.group&&q.group!==q.tags[0])
    basis.setAttribute('aria-label',t('归组方式','Group by'))
    basis.replaceChildren(new Option(t('自动细分','Subtopics'),'1'),new Option(t('首个标签','First tag'),'0'))
    basis.value=auto?'1':'0'
    $('sidebar').classList.toggle('dense',groups.size>=8||!!hints.length)
    $('hints').hidden=!hints.length
    $('hints').firstElementChild.textContent=t('候选线索 · 点线','Dotted hints')+' · '+hints.length
    pressed('hints',showHints)
    set('groups',t('问题分组 · 点击显隐','Groups · Toggle'))
    set('all',t('全选','All'));$('all').disabled=!hidden.size
    $('chips').replaceChildren()
    for(const [name,g] of groups){
      const b=el($('chips'),'button',null,'chip')
      b.style.setProperty('--tone',g.color)
      el(b,'i');el(b,'span',name||t('未分组','Untagged'));el(b,'small',g.count)
      b.setAttribute('aria-pressed',!hidden.has(name))
      b.onclick=()=>toggleGroup(name)
    }
    set('layers',t('显示层','Layers'))
    $('ground').firstElementChild.textContent=t('根据层','Grounds')+' · '+usage.length+t(' 次引用',' uses')
    $('ground').disabled=!grounds.length
    pressed('ground',layer)
    $('shared').hidden=!layer
    set('shared',t('仅共用根据','Shared grounds only'))
    pressed('shared',shared)
    set('global',t('全图','Overview'));set('local',t('局部图谱','Neighborhood'))
    pressed('global',!local);pressed('local',local)
    $('local').disabled=!focus
    $('local').title=focus?t('直接相连，开启根据层后包含共用根据','Direct neighbors, plus shared grounds when enabled'):t('先选择一个节点','Select a node first')
    const legend=$('legend')
    legend.replaceChildren()
    el(legend,'h2',t('如何读图','Reading the map'))
    for(const [style,text] of [['direct',t('追问 → 前问','Follow-up → prior question')],['lineLink',t('理解线关系或修订','Linked lines or revision')],['via',t('沿回答追溯，待核对','Via reply · verify')],['use',t('引用 → 根据','Use → ground')]]){
      const row=el(legend,'div')
      el(row,'i',null,style);el(row,'span',text)
    }
    if(curated)el(legend,'small',t('青色点线是 Agent 的解释，点节点查看理由。','Teal dots show agent interpretations. Select a node for reasons.'))
    if(hints.length)el(legend,'small',t('紫色点线仅提示同会话中相近的记录，不能确认追问。','Dotted purple links suggest nearby questions in a session.'))
    el(legend,'small',t('？候选或暂无解释　◆ 根据','? Candidate or no line   ◆ Ground'))
}
