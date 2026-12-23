import {makeHost,caps,V2_CAPS,checkView} from './go-schema.mjs'
import {openMemory} from '../memory.js'
import {offerGoGuide} from '../go-intro.js'

export function feedbackTests({home,l1,lRej,invoke,subscribe,check}){
  const host=makeHost({withGo:true,homeDir:home})
  const panel=host.registered.panels.get('inquiry')
  const scope={sessionId:'s1',messageId:'m1'}
  const session={sessionId:'s1'}
  const view=(s=scope,lang='zh-CN')=>panel.view(s,caps(lang,V2_CAPS))
  const buttons=v=>v.children.flatMap(n=>n.type==='actions'?n.items:n.type==='stack'?buttons(n):[])
  const args=(name,s)=>buttons(view(s)).find(x=>x.label===name)?.action.args
  const submit=(value,s=scope)=>invoke(panel,'feedback',s,value)?.toast
  const probe=openMemory({homeDir:home})
  const status=()=>probe.read('line',l1.id).status
  const verdict=()=>probe.actionView('s1','m1').feedback?.verdict
  try {
    check('intro: no active client after disposal',!offerGoGuide(home,'s1','zh'))
    const feed=subscribe(panel,scope,'zh-CN')
    check('intro: active scope only',!offerGoGuide(home,'s2','zh')&&offerGoGuide(home,'s1','en').includes('walkthrough'))
    check('intro: once per library',!offerGoGuide(home,'s1','zh'))
    check('review: no unrelated list in message feed',Object.keys(feed.data).length===0)
    feed.cleanup()
    check('guide: insert a draft only',invoke(panel,'guide',session)?.[0]?.type==='insert')
    const report=checkView(view(),{budget:'panel'})
    check('review: native message UI',!report.issues.length,JSON.stringify(report.issues))
    check('review: translated feedback',buttons(view(scope,'en-US')).some(x=>x.label==='Understood'))
    check('review: unrelated session has no controls',!buttons(view({...scope,sessionId:'s2'})).length)
    const yes=args('理解')
    check('review: target is bound',yes?.lineId===l1.id)
    check('review: wrong message and session rejected',submit({...yes,lineId:lRej.id})!=='已更新'&&submit(yes,{...scope,sessionId:'s2'})!=='已更新')
    check('review: line only',submit(yes)==='已更新'&&status()==='confirmed'&&!verdict())
    check('review: stale press rejected',submit(yes)!=='已更新'&&status()==='confirmed')
    check('review: independent verdict',submit(args('不认可'))==='已更新'&&verdict()==='rejected'&&status()==='confirmed')
    check('review: restore proposal',submit(args('✓ 理解'))==='已更新'&&status()==='proposed'&&verdict()==='rejected')
    check('review: undo verdict',submit(args('✓ 不认可'))==='已更新'&&!verdict())
    invoke(panel,'open',session,{id:l1.id,kind:'line'})
    check('review: panel detail without message scope',submit(args('不理解',session),session)==='已更新'&&status()==='rejected')
    check('review: stale detail cannot write after back',!!invoke(panel,'back',session)&&submit(yes,session)!=='已更新'&&status()==='rejected')
    const extra={sessionId:'s1',messageId:'m-extra'}
    const answer=probe.recordEvent({...extra,kind:'answer',result:'五个步骤'})
    const add=(sourceKind,i)=>{
      const q=probe.recordEvent({sessionId:'s1',kind:'question',sourceKind,question:'第 '+i+' 步？'})
      return probe.recordLine({questionId:q.id,answerEventId:answer.id,status:'open',open:'试试看'})
    }
    const inferred=add('reconstructed',0)
    const steps=Array.from({length:5},(_,i)=>add('he_asked',i+1))
    const first=args('理解',extra)
    check('review: inferred explanation hidden and unwritable',first?.lineId===steps[0].id&&submit({...first,lineId:inferred.id},extra)!=='已更新')
    check('review: undo restores an open issue',submit(first,extra)==='已更新'&&submit(args('✓ 理解',extra),extra)==='已更新'&&probe.read('line',steps[0].id).status==='open')
    check('review: four of five lines on first page',buttons(view(extra)).filter(x=>x.label==='理解').length===4&&!checkView(view(extra)).issues.length)
    invoke(panel,'page',extra,args('下一页',extra))
    const last=args('不理解',extra)
    check('review: final page selects the right explanation',last?.lineId===steps[4].id&&!!args('上一页',extra))
    probe.reviseLine({lineId:steps[4].id,result:'更正'})
    check('review: cannot confirm superseded line',submit(last,extra)!=='已更新'&&probe.read('line',steps[4].id).status==='superseded')
  }finally{probe.close();host.dispose()}
}
