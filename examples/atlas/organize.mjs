// Display metadata for a selected slice only. Keep source domains and recorded edges intact.
const analysis=[
  [/形式化|量词|符号读法|formaliz|quantifier|notation/i,'形式化与语言','Formal language'],
  [/实数|切割|完备性|紧致|连续性|连续与|real numbers?|dedekind|completeness|compactness|continuity/i,'实数与连续性','Reals and continuity'],
  [/合法性|发生|历史|高数解题|histor|genesis|foundations?/i,'发生与基础','Origins and foundations'],
  [/复习|地图|主线|整体结构|知识体系|学科结构|review|overview|roadmap/i,'全局与复习','Overview and review'],
]
function topic(n){
  const tags=n.domains||[],recorded=n.recordedDomains||[]
  const name=n.object||''
  const preferred=recorded.find(tag=>tag!==n.primaryDomain)||recorded[0]||tags[0]||''
  if(tags.some(tag=>/^(数学分析|实分析|微积分|mathematical analysis|real analysis|calculus)$/i.test(tag))){
    const match=analysis.find(([pattern])=>pattern.test(name+' '+(n.data.object_type||'')))
    if(match)return {group:match[1],groupEn:match[2]}
  }
  if(tags.some(tag=>/^(算法|数据结构|algorithms?|data structures?)$/i.test(tag))){
    const match=name.match(/线段树|树状数组|二分查找|动态规划|并查集|segment tree|binary search|dynamic programming|union.find/i)
    if(match)return {group:match[0]}
  }
  return {group:preferred}
}

function title(n){
  const full=(n.object||'').trim()
  if(!full)return ''
  const clean=full.replace(/\s+/g,' ').replace(/（[^（）]*）$/u,'').trim()||full
  if(clean.length<=11)return clean
  const trimmed=clean.replace(/^(数学分析|高等数学|微积分|数据结构|线性代数)(?:的|[：:· ]+)?/u,'')
    .replace(/^(与|和|及)/u,'')
    .replace(/递归实现与迭代实现/u,'递归与迭代')
    .replace(/「([^」]+)」/gu,'$1').replace(/的验证$/u,'验证')
    .replace(/(为什么|为何)是[^；;]+[；;]/u,' · ')
  return trimmed.length>=4?trimmed:clean
}

export function organize(items,questions,relations){
  const byId=new Map(items.map(n=>[n.id,n]))
  for(const q of questions){
    const n=byId.get(q.id)
    if(n.object){q.object=n.object;q.title=title(n)}
    Object.assign(q,topic(n))
  }
  // Every inferred pair stays outside relations and outside Markdown backlinks.
  // The most recent *selected* question can differ from the previous conversation turn.
  const pairs=new Set(relations.map(e=>JSON.stringify([e.from,e.to].sort())))
  const previous=new Map(),hints=[]
  for(const n of items.slice().sort((a,b)=>a.at-b.at)){
    if(!n.sessionId || !Number.isFinite(n.at))continue
    const recent=(previous.get(n.sessionId)||[]).filter(p=>n.at-p.at<=7200000)
    previous.set(n.sessionId,[n,...recent])
    const last=recent[0]
    if(!last||pairs.has(JSON.stringify([last.id,n.id].sort())))continue
    const context=n.data.situation||''
    // A named object can refer past an intervening aside. Require a distinctive fragment.
    const named=recent.find(p=>[p.object||'',...(p.object||'').split(/[与、；：()（）]| and /i)].some(part=>{
      const term=part.trim()
      return term.length>=(/[\u4e00-\u9fff]/u.test(term)?4:9)&&
        !p.domains.includes(term)&&context.includes(term)
    }))
    if(named){
      if(!pairs.has(JSON.stringify([named.id,n.id].sort())))
        hints.push({from:n.id,to:named.id,kind:'object_hint'})
      continue
    }
    const minutes=(n.at-last.at)/60000
    const same=n.recordedDomains?.some(tag=>last.recordedDomains?.includes(tag))
    const cue=/上一轮|前一轮|刚才|上次|已给|刚把|接着|追问|插问|previous (turn|reply)|follow.up|just (asked|explained)/i.test(n.data.situation||'')
    const kind=minutes<=120&&cue?'context_hint':minutes<=30&&same?'session_hint':null
    if(kind)hints.push({from:n.id,to:last.id,kind})
  }
  return hints
}
