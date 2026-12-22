import { tr } from './language.js'

// Only a cue for the current tutor. No classification is persisted and this
// never creates a question or marks something as understood.
export function questionCue(text, state) {
  const s=String(text).trim()
  const previous=state.askStep
  state.askStep=0
  if (!s || s.length>900 || /别追问|不用问|不要问|先放放|不想说|不用了|直接(答|讲|说|解释)|先不|算了|换个话题|直接给|just (explain|answer)|don['’]t ask|leave it|move on/i.test(s)) return ''
  const explicit=/帮我(把.{0,24})?(提问|问出来|问清楚|整理成问题|说清|变成问题)|怎么(把.{0,18})?(问出来|提问)|how (can|do) i (ask|phrase)|help me (formulate|ask|phrase)/i.test(s)
  const vague=/说不(清|出来)|不知道(怎么|该|如何)问|哪里(不对|怪)|怪怪的|有点(怪|别扭|不对劲|奇怪|悬)|总觉得.{0,16}(不对|奇怪|别扭|少了)|和我想的(不一样|不同)|好像(漏|少|跳)|不知.{0,5}怎么说|something (feels|seems|is) (off|wrong|odd)|can['’]t (quite )?(put|pin|phrase)|don['’]t know (how|what) to ask/i.test(s)
  if (!explicit && /[?？]|为什么|怎么会|凭什么|what makes|^why\b/i.test(s)) return ''
  if(previous && /不是这个|不是这样|不太对|不是.{0,15}而是|都不是|不对，|neither|not quite|that['’]s not/i.test(s)){
    return tr('撤回刚才的猜法，沿他的改词走。别重复选项。仍难表述就请他指一个具体瞬间，也可先放下。','Drop your guess. Follow their correction. Invite one concrete moment or leave it open. No repeated choices.')
  }
  if(previous===1 && (vague || /本来|以为|但是|可是|就在|这里|这一|原来|反而|其实|expected|instead|right (here|there)|thought|but /i.test(s))){
    state.askStep=2
    return tr('若仍在定位同一处，借他的词试拟一句最小疑问，标明是猜测，留给他换词或否定。先别抢答。','If still on that difficulty, offer one tentative question in their words. Invite a correction before answering.')
  }
  if((!explicit&&!vague)||previous===2)return ''
  state.askStep=1
  return tr('若还说不清疑问，接住最具体的原话。只问一句：从哪一刻开始和预期不同？已知差异就试拟一句，允许改词或搁置。不要替他认领。','If the question is still unclear, echo the exact sticking point. Ask only where expectation and experience diverged, or offer one tentative question if clear. Allow edits or a pause.')
}
