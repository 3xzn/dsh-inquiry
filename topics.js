// Derived retrieval tags never overwrite the open vocabulary recorded by the learner/model.
const families = new Map()
function family(parent, names) {
  for (const name of names.split(' ')) families.set(name, parent)
}
family('数学','数学分析 高等数学 微积分 实分析 复分析 代数 抽象代数 线性代数 数论 解析数论 几何 拓扑学 概率论 数理逻辑 集合论 代数复杂度 代数复杂性')
family('计算机科学','算法 数据结构 编程基础 操作系统 计算复杂度 计算复杂性 复杂性理论 计算理论 系统架构 计算机网络 数据库 软件工程 人工智能 机器学习 深度学习 编译原理 Android 协议逆向')
family('物理学','力学 经典力学 量子力学 电磁学 相对论 热力学')
family('语言学','语用学 音系学 句法学')
family('音乐','和声学 乐理 曲式分析')
family('哲学','哲学研究 历史哲学 分析哲学 语言哲学 政治哲学 科学哲学 认识论 本体论 形而上学 现象学')
const broad = new Set([...families.values(),'物理学','化学','生物学','音乐','艺术','文学','语言学','社会学','经济学','历史学','心理学','教育学'])
const alternate = new Map([['代数复杂性','代数复杂度'],['计算复杂性','计算复杂度']])
for (const [a,b] of [...alternate]) alternate.set(b,a)

export function topics(value, context='') {
  let tags=value
  if (typeof tags==='string') {
    try { tags=JSON.parse(tags) } catch { tags=[] }
  }
  const recordedDomains=[...new Set((Array.isArray(tags)?tags:[]).filter(s=>typeof s==='string').map(s=>s.trim()).filter(Boolean))]
  const all=new Set(recordedDomains)
  // 有明确学科名时也能给早期漏标记录提供入口。避免用“分析”“语言”等泛词猜测。
  for (const term of ['代数复杂度','代数复杂性','计算复杂度','计算复杂性','符号学','数学分析','解析数论','分析哲学','历史哲学']) {
    if (context.includes(term)) all.add(term)
  }
  for (const tag of [...all]) {
    if (alternate.has(tag)) all.add(alternate.get(tag))
    if (tag==='代数复杂度'||tag==='代数复杂性') {
      all.add('计算复杂度')
      all.add('计算复杂性')
      all.add('计算机科学')
    }
    if (families.has(tag)) all.add(families.get(tag))
  }
  if (all.has('符号学') && /哲学语境|哲学视角|哲学问题|哲学意义|哲学框架|哲学范畴|认识论|本体论|形而上学|现象学/.test(context)) all.add('哲学')
  const primaryDomain=recordedDomains.find(t=>broad.has(t))
    || (all.has('代数复杂度') && '数学')
    || recordedDomains.map(t=>families.get(t)).find(Boolean)
    || [...all].find(t=>broad.has(t))
    || [...all][0] || ''
  const inferredDomains=[...all].filter(t=>!recordedDomains.includes(t))
  const domains=primaryDomain?[primaryDomain,...[...all].filter(d=>d!==primaryDomain)]:[]
  return {recordedDomains,inferredDomains,primaryDomain,domains}
}
export function topicsFor(row) {
  return topics(row?.domains,[row?.object,row?.question,row?.intent,row?.quote].join(' '))
}
