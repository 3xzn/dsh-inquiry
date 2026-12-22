import { join } from 'node:path'
import assert from 'node:assert/strict'
import { openMemory } from '../memory.js'
import { review } from '../review.js'

export function testReview(check,root){
  const m=openMemory({homeDir:join(root,'review')})
  try{
    const event=(kind,args)=>m.recordEvent({kind,sessionId:'a',...args})
    const q=(question,overrides={})=>event('question',{object:'拍',domains:['声学','音乐'],question,sourceKind:'he_asked',...overrides})
    const old=q('旧猜测',{sourceKind:'reconstructed'})
    const one=q('为何变化？',{supersedes:old.id,intent:'找原因'})
    const two=q('怎样调音？',{follows:one.id})
    const three=q('其他可能？',{sourceKind:'reconstructed'})
    const four=q('旧回答？')
    event('answer',{result:'只有回答',answerTo:four.id})
    const outside=q('外部',{sessionId:'b',domains:['其他']})
    const supporting=m.recordGround({content:'第一条理由'})
    const stale=m.recordGround({content:'不再使用的理由'})
    const add=(question,gs,overrides={})=>m.recordLine({
      questionId:question.id,answerEventId:event('answer',{sessionId:question.session_id,result:'解释'}).id,
      result:'结论',grounds:gs,connection:'推理步骤',...overrides})
    const previous=add(one,[stale])
    m.reviseLine({lineId:previous.id,grounds:[supporting],result:'新解释',connection:'步骤'})
    add(one,[supporting],{open:'振幅不等呢？'})
    add(two,[supporting])
    add(outside,[supporting])
    m.recordGround({content:'修订',supersedes:supporting.id})
    const set=m.createQuestionSet({name:'选中',questionIds:[one.id,three.id]})
    const before=m.stats().rows
    const run=opts=>review(m.viewRows(),opts)
    const map=run({domain:'音乐'})
    check('review counts distinct current questions',map.total===1 && map.questions===4 && map.items[0].candidates===1)
    check('open and stale evidence are separate',map.items[0].open===1 && map.items[0].toCheck===2)
    const list=run({mode:'questions',sessionId:'a'}).items
    check('a candidate is not an asked question',list.find(x=>x.id===three.id).reasons.includes('candidate'))
    check('answer only separated from unanswered',list.find(x=>x.id===four.id).reasons.join()==='answerOnly')
    check('competing lines remain visible',list.find(x=>x.id===one.id).lineCount===2)
    const evidence=run({mode:'grounds',sessionId:'a'})
    const g=evidence.items[0]
    check('scoped evidence excludes replaced lines',evidence.total===1 && g.status==='superseded' && g.id===supporting.id)
    check('two questions, three uses',g.questions===2 && g.uses===3 && !JSON.stringify(evidence).includes(outside.id))
    const impact=run({mode:'questions',groundId:g.id,setId:set.id})
    check('ground impact respects selection',impact.total===1 && impact.items[0].id===one.id)
    const first=run({mode:'questions',k:1}),next=run({mode:'questions',k:1,offset:first.nextOffset})
    check('review paging and completion',first.nextOffset===1 && first.items[0].id!==next.items[0].id && !impact.nextOffset)
    assert.throws(()=>run({k:-1}))
    assert.throws(()=>run({domain:' '}))
    check('review never modifies records',JSON.stringify(before)===JSON.stringify(m.stats().rows))
  } finally {m.close()}
}
