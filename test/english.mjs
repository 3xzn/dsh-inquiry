import { checkHelp } from './help.mjs'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Run in the wire harness using only its temporary, synthetic library.
export async function checkEnglish({root, check, makeAgent, userMessage}) {
  const load = file => import(pathToFileURL(join(root, file+'.js')).href)
  const { hostLanguage, withLanguage, fmt } = await load('language')
  const { topics } = await load('topics')
  const { wantsRecall } = await load('recall')
  const { openLibrary } = await load('library')
  const { createActionRoute } = await load('actions')
  const protocol = await load('protocol')
  const homeDir = join(root,'english')
  const tools = new Map(), hooks = new Map(), sections = new Map(), commands = new Map()
  const dispose = []
  const ctx = {
    get(name) {
      if (name === 'commands') return {register(command){commands.set(command.name,command)}}
      if (name === 'settings') return {describe(){return [{ns:'locale',value:{preference:'en-GB'}}]}}
    },
    tools:{register(tool){tools.set(tool.name, tool)}},
    effect(fn){const d=fn(); if (typeof d==='function') dispose.push(d)},
    on(name,fn){hooks.set(name,fn)},
    systemPrompt:{section(s){sections.set(s.name,s.text)}},
  }
  const clean = value => !/\p{Script=Han}/u.test(JSON.stringify(value))
  const agent = makeAgent({id:'inquiry-en'})
  const run = (name,args={}) => tools.get('inquiry_'+name).execute(args,{agent})
  try {
    check('host reads DSH locale preference',hostLanguage(ctx,{locale:''})==='en')
    check('host accepts an override',hostLanguage(ctx,{locale:'zh-CN'})==='zh')
    const mixed=await Promise.all(['zh','en'].map(locale=>withLanguage(locale,async()=>{
      await Promise.resolve()
      return fmt('原文 {}','Original {}','{} 原文')
    })))
    check('parallel calls preserve quotes',mixed.join('/')==='原文 {} 原文/Original {} 原文')
    for(const name of ['host','preset'])await (await load(name)).apply(ctx,{homeDir,locale:'en',dream:false,reflect:false})
    check('English tools and schemas', tools.size===16 && clean([...tools.values()]))
    const prompt=sections.get('dsh-inquiry:protocol')
    check('open objects of understanding',clean(prompt)&&prompt.includes('Anything can be an object')&&prompt.includes('two examples'))
    check('English prompt honors exclusions',prompt.includes('skip all writes'))
    check('English commands',commands.size===2 && clean([...commands.values()]))
    const error=commands.get('inquiry-reflect').handler({})
    check('English command error',error.kind==='error'&&clean(error))
    for(const [name,prefix] of [['reflectionPrompt','Inquiry reflection:'],['dreamPrompt','Inquiry review:']]){
      const task=withLanguage('en',protocol[name],'Examples')
      check(name+' has a foldable English marker',clean(task)&&task.includes(prefix)&&task.includes('Examples'))
    }
    check('asks to resume',wantsRecall('Can we pick up where we left off?'))
    check('fresh start takes priority',!wantsRecall('Start fresh, skip last time.')&&!wantsRecall('Don’t resume our previous session'))
    const tags=topics(['Algebraic Complexity'])
    check('tags keep original spelling',tags.recordedDomains[0]==='Algebraic Complexity' && tags.primaryDomain==='Mathematics')
    check('cross-disciplinary tags',tags.domains.includes('Computational complexity') && tags.domains.includes('Computer science'))
    check('semiotics context matters',topics(['Semiotics'],'philosophical inquiry').domains.includes('Philosophy')&&!topics(['Semiotics']).domains.includes('Philosophy'))
    const message=userMessage('Why do the two strings beat?')
    const step=await hooks.get('agent/pre-step')({agent,messages:[message]},async()=>({kind:'enter',messages:[message]}))
    check('English injection',clean(step.messages)&&step.messages.length===3&&step.messages[0].content[0].text.includes('Learner portrait'))
    await run('record',{kind:'portrait',portraitKind:'language',content:'Keep examples brief.'})
    const agreement=sections.get('dsh-inquiry:language-contract')()
    check('English agreement',clean(agreement)&&agreement.includes('Keep examples brief.'))
    const question=await run('record',{kind:'event',eventKind:'question',sourceKind:'he_asked',question:'Why do the strings beat?',domains:['Music','Acoustics'],quote:'Why do the two strings beat?'})
    const answer=await run('record',{kind:'event',eventKind:'answer',result:'A pulse'})
    const ground=await run('ground',{content:'Nearby frequencies'})
    const line=await run('line',{action:'add',questionId:question.id,answerEventId:answer.id,grounds:[{id:ground.id}],connection:'The phases drift.',result:'A pulse'})
    check('English receipt',tools.get('inquiry_record').output.render({},question)[0].text.includes('Saved event'))
    for(const name of ['methods','open','portrait','trace','read','view','graph','review']){
      const result=await run(name,name==='read'?{kind:'line',id:line.id}:{})
      check('English '+name,clean(result)&&result.text.length>0,result.text.slice(0,180))
    }
    for(const depth of ['map','index','argument','genesis']){
      const note=await run('note',{depth,domain:'music'})
      const text=readFileSync(note.path,'utf8')
      check('English Markdown '+depth,clean(text)&&text.includes('Source IDs')&&text.includes('Generated'),text.slice(0,130))
    }
    const library=openLibrary(join(homeDir,'learn.db'),{locale:'en'})
    try {
      check('graph tag case',library.graph({domain:'MUSIC'}).nodes.some(n=>n.id===question.id))
      let warning=''
      try { library.graph({kind:'unknown'}) } catch(e){warning=e.message}
      check('English library error',warning.includes('Unsupported'))
    } finally {library.close()}
    const route=createActionRoute(()=>{throw Error('must not open')})
    const response=await route.resource(new Request('http://localhost/api/dsh-inquiry/view',{method:'POST',headers:{'Accept-Language':'en-US,en;q=0.9'}}),{principal:{kind:'owner'}})
    check('HTTP error language',response.status===405&&(await response.json()).error.includes('GET required'))
    const words=await run('record',{kind:'event',eventKind:'utterance',quote:'我想听听原声。'})
    check('preserve originals',(await run('read',{kind:'event',id:words.id})).text.includes('我想听听原声。'))
    await checkHelp({root, load, check, tools, run})
    const cue=(await load('asking')).questionCue
    const stage={}
    check('specific discomfort invites a contrast',cue('总觉得这里有点怪',stage).includes('预期'))
    check('contrast invites one tentative question',cue('我本来以为会继续',stage).includes('试拟'))
    check('drop a rejected hypothesis',cue('都不是',stage).includes('撤回') && !stage.askStep)
    check('direct requests and topic switches take priority',!cue('哪里不对？直接解释',stage) && !cue('帮我改格式',stage))
    const msg=userMessage('Something feels off.')
    const guided=await hooks.get('agent/pre-step')({agent,messages:[msg]},async()=>({kind:'enter',messages:[msg]}))
    check('localized coaching in existing notice',guided.messages.at(-2).content[0].text.includes('expectation'))
    const u=await run('record',{kind:'event',eventKind:'utterance',quote:'Something feels off.'})
    const candidate=await run('record',{kind:'event',eventKind:'question',sourceKind:'reconstructed',sourceEvent:u.id,question:'A timing error?'})
    const changed=await run('record',{kind:'event',eventKind:'question',sourceKind:'he_asked',quote:'Why did I expect a sound?',question:'Why did I expect a sound?',supersedes:candidate.id})
    const edges=JSON.parse((await run('graph',{id:candidate.id})).text).edges
    check('two distinct utterances and one revision',changed.sourceEvent!==u.id && edges.some(e=>e.kind==='quoted_from' && e.to===u.id) && edges.some(e=>e.kind==='supersedes' && e.from===changed.id))
  } finally {for (const close of dispose.reverse()) close()}
}
