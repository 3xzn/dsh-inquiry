import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// Exercise the examples as printed, with the wire harness's disposable tools.
export async function checkHelp({root, load, check, tools, run}) {
  const homeDir = join(root, 'manual-only')
  const registry = new Map()
  await (await load('host')).apply({
    tools:{register(tool){registry.set(tool.name,tool)}},
    effect(fn){fn()},
    get(){},
  },{homeDir,locale:'zh'})
  const help = registry.get('inquiry_help')
  const index = (await run('help')).text
  check('English host selects English help',index.includes('extensions · ') && !/\p{Script=Han}/u.test(index))
  check('Chinese host selects Chinese help',(await help.execute({})).text.includes('先判断用户想做什么'))
  await assert.rejects(help.execute({topic:'../learn.db'}),/未知帮助主题/)
  await assert.rejects(help.execute({locale:'../'}),/zh/)
  for (const locale of ['zh','en']) {
    const ids = help.parameters.properties.topic.enum
    const examples = {}
    const contents = (await help.execute({locale})).text
    check(locale+' overview explains what carries over', (locale==='zh'
      ? ['本地数据库','第二条','提示','前提','自己开发']
      : ['local database','second','hint','premise','custom readers']).every(word=>contents.includes(word)))
    for (const topic of ids) {
      const {text} = await help.execute({topic,locale})
      assert.ok(text.startsWith('## '+topic+' · ') && contents.includes(text.split('\n')[0].slice(3)))
      for (const [,path] of text.matchAll(/\]\(([^)#]+)\)/g)) {
        const docs = 'https://github.com/3xzn/dsh-inquiry/blob/main/docs/'
        assert.ok(path.startsWith(docs) && existsSync(new URL('../docs/'+path.slice(docs.length),import.meta.url)),path)
      }
      examples[topic] = Array.from(text.matchAll(/`(inquiry_\w+)` `(\{[^`\n]+\})`/g),([,tool,json])=>{
        const args = JSON.parse(json)
        const schema = tools.get(tool).parameters
        for (const key of Object.keys(args)) assert.ok(schema.properties[key],tool+'.'+key)
        for (const key of schema.required ?? []) assert.ok(key in args,tool+'.'+key)
        return [tool.slice('inquiry_'.length),args]
      })
    }
    check(locale+' help index covers the manual',ids.length===16 && Object.values(examples).flat().length===17)
    const atlas=(await help.execute({topic:'atlas',locale})).text
    const paths=JSON.parse(atlas.split('\n').at(-1))
    assert.ok(existsSync(join(paths.scripts,'curate.mjs')) && paths.db===join(homeDir,'learn.db'))
    assert.ok(atlas.includes('--apply') && atlas.includes('snapshot'))
    const refs = {}
    const execute = ([name,args],override) => run(name,{
      ...JSON.parse(JSON.stringify(args),(_,v)=>typeof v==='string' && Object.hasOwn(refs,v)?refs[v]:v),
      ...override,
    })
    for (const [i,key] of ['Q','A','G','L'].entries()) refs[key]=(await execute(examples.record[i])).id
    refs.Q1=refs.Q
    const other = question => execute(examples.record[0],{question,quote:question})
    refs.Q2=(await other('How does this help tune a string?')).id
    const unanswered=(await other('Does it work with three tones?')).id
    await execute(examples.record[3],{questionId:refs.Q2})
    await execute(examples.record[3],{connection:'Consider the amplitude envelope.'})
    const graph = async i => JSON.parse((await execute(examples.graph[i])).text)
    const first=await graph(0), lines=await graph(1), detail=await graph(2), shared=await graph(3)
    check(locale+' example includes unanswered questions',first.nodes.some(n=>n.id===unanswered)
      && !first.edges.some(e=>e.kind==='explains' && e.to===unanswered))
    check(locale+' two explanations',lines.nodes.length===2 && lines.nodes.some(n=>n.id===refs.L))
    check(locale+' trace answer and grounds', [['uses',refs.G],['draws_from',refs.A],['explains',refs.Q]]
      .every(([kind,to])=>detail.edges.some(e=>e.from===refs.L && e.kind===kind && e.to===to)))
    const questions = new Set(shared.nodes.map(n=>n.data.question_id))
    check(locale+' trace shared ground',questions.size===2 && questions.has(refs.Q) && questions.has(refs.Q2))
    for (const item of [...examples.resume,...examples.view]) assert.ok((await execute(item)).text)
    refs.S=(await execute(examples.organize[0])).id
    const preview=await execute(examples.organize[1])
    const note=readFileSync((await execute(examples.organize[2])).path,'utf8')
    check(locale+' preview and export question set',!!preview.text && note.includes(refs.Q1) && note.includes(refs.Q2) && !note.includes(unanswered))
  }
  check('help alone creates no learning library',!existsSync(homeDir))
}
