import { organize } from '../examples/atlas/organize.mjs'
import { brief, curate } from '../examples/atlas/curate.mjs'
import { save } from '../examples/atlas/export.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { join,resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const {chromium}=createRequire(join(resolve(process.env.INQUIRY_BROWSER_DEPS||'.'),'package.json'))('playwright-core')
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE})
try{
  for(const width of [1360,390]){
    const p=await browser.newPage({viewport:{width,height:846},locale:'zh-CN'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())})
    p.setDefaultTimeout(3000)
    await p.goto(pathToFileURL(resolve(process.argv[2]||'examples/atlas/index.html')).href)
    const count=selector=>p.locator(selector).count()
    const click=selector=>p.locator(selector).first().click()
    const node=id=>'[data-id="'+id+'"] .dot'
    const menu=async()=>{if(width<1100)await click('#menu')}
    const dismiss=async()=>{if(width<1100)await click('#dismiss')}
    async function preview(name){
      if(process.env.ATLAS_PREVIEW){
        await p.mouse.move(0,0)
        await p.screenshot({path:join(process.env.ATLAS_PREVIEW,width+name+'.png')})
      }
    }
    async function noOverlap(){
      const collisions=await p.locator('.name').evaluateAll(names=>{
        const boxes=names.map(n=>n.getBoundingClientRect())
        return boxes.flatMap((a,i)=>boxes.slice(i+1).filter(b=>
          a.right>b.left&&a.left<b.right&&a.top<b.bottom&&a.bottom>b.top).map(()=>names[i].textContent))
      })
      assert.deepEqual(collisions,[])
    }
    assert.equal(await count('.node'),21)
    assert.equal(await count('.edge'),27)
    assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
    await noOverlap()
    await preview('')
    await click(node('Q1'))
    assert.equal(await count('article .line'),2)
    assert.equal(await count('.edge.lit'),5)
    assert.match(p.url(),/#Q1$/)
    await click('#trace')
    await click(node('Q13'))
    assert.match(await p.locator('.route').innerText(),/3 步/)
    assert.equal(await count('.edge.lit'),3)
    assert.equal(await count('.route div'),3)
    await preview('-route')
    await click('#trace')
    await click('#back')
    await click('.nearby')
    assert.equal(await count('.node'),6)
    await preview('-detail')
    await click('article button.premise')
    assert.match(await p.locator('article').innerText(),/不再成立/)
    assert.equal(await count('.node.premise'),1)
    await click('#back')
    assert.match(p.url(),/#Q1$/)
    await click('#close')
    await menu()
    await click('.chip')
    assert.equal(await count('.node:not(.premise)'),18)
    await click('#all')
    await dismiss()
    await click('#theme')
    assert.equal(await count('body.dark'),1)
    await noOverlap()
    assert.equal(await count('.node.premise'),14)
    await preview('-grounds')
    await menu()
    await click('#shared')
    const sharedCount=await count('.node.premise')
    assert.ok(sharedCount>0&&sharedCount<14)
    await click('#shared')
    await dismiss()
    await menu()
    await click('#ground')
    assert.equal(await count('.node.premise'),0)
    await p.locator('#mode').selectOption('3')
    assert.ok(await count('#list button')>3)
    await p.locator('#mode').selectOption('1')
    assert.equal(await count('#list button'),2)
    await p.locator('#mode').selectOption('0')
    await p.locator('#search').fill('补零 十秒')
    assert.equal(await count('.node.hit'),1)
    await p.locator('#search').press('Enter')
    assert.match(p.url(),/#Q13$/)
    await p.reload()
    assert.match(await p.locator('article h1').innerText(),/补零/)
    await p.keyboard.press('Escape')
    assert.equal(await count('#drawer:visible'),0)
    await click('#lang')
    assert.match(await p.locator('#count').innerText(),/Sample/)
    const dot=p.locator(node('Q2'))
    const {x,y,width:w,height:h}=await dot.boundingBox()
    const a=x+w/2,b=y+h/2
    await p.mouse.move(a,b)
    await p.mouse.down()
    await p.mouse.move(a-30,b-45,{steps:6})
    await p.mouse.up()
    assert.equal(await count('.pinned'),1)
    assert.equal(await count('#drawer:visible'),0)
    await p.mouse.dblclick(a-30,b-45)
    assert.equal(await count('.pinned'),0)
    await click('#plus')
    assert.ok((await dot.boundingBox()).width>w)
    await click('#fit')
    assert.ok(Math.abs((await dot.boundingBox()).width-w)<.5)
    await click('#reset')
    assert.deepEqual(errors,[])
    console.log('PASS',width)
    await p.close()
  }
  const tmp=mkdtempSync(join(tmpdir(),'atlas-browser-'))
  try{
    const p=await browser.newPage({viewport:{width:1360,height:846}})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(4000)
    const items=['积分与面积','量词次序','实数的完备性','求导','邻域'].map((object,i)=>({
      object,id:'q'+i,at:i*60000,sessionId:i===4?'other':'s',primaryDomain:'数学',
      domains:['数学','数学分析'],recordedDomains:['数学分析'],
      data:{situation:i===2?'刚才在讨论积分与面积。':''},
    }))
    const questions=items.map(n=>({id:n.id,text:'请说明'+n.object,tags:n.domains,lines:[]}))
    const relations=[{from:'q3',to:'q2',kind:'follows'}]
    const hints=organize(items,questions,relations)
    assert.deepEqual(hints.map(e=>[e.from,e.to,e.kind]),[
      ['q1','q0','session_hint'],['q2','q0','object_hint']])
    assert.equal(questions[1].group,'形式化与语言')
    assert.equal(questions[2].group,'实数与连续性')
    const slice=save({version:1,questions,relations,hints,grounds:[]},join(tmp,'topics'))
    await p.goto(pathToFileURL(slice).href)
    assert.equal(await p.locator('.chip').count(),3)
    assert.equal(await p.locator('.clue').count(),2)
    assert.equal(await p.locator('.clue[marker-end]').count(),0)
    await p.click('#hints')
    assert.equal(await p.locator('.edge').count(),1)
    await p.selectOption('#basis','0')
    assert.equal(await p.locator('.chip').count(),1)
    await p.click('#lang')
    await p.selectOption('#basis','1')
    assert.match(await p.locator('#chips').innerText(),/Formal language/)
    const raw={version:1,questions,relations,hints,grounds:[]}
    const curated=curate(raw,{snapshot:brief(raw).snapshot,topics:{Q001:'Merged'},
      titles:{Q001:'Reworded'},links:[{from:'Q001',to:'Q003',note:'Confirm scope.'}]})
    await p.goto(pathToFileURL(save(curated,join(tmp,'edited'),'en')).href)
    assert.equal(await p.locator('.edge.editorial').count(),1)
    assert.equal(await p.locator('.edge.clue').count(),1)
    assert.match(await p.locator('#chips').innerText(),/Merged/)
    await p.locator('[data-id=q0] .dot').click()
    assert.match(await p.locator('.editorNote').innerText(),/Confirm scope/)
    await p.locator('.editorNote button').click()
    assert.match(p.url(),/#q2$/)
    await p.click('#editorial')
    assert.equal(await p.locator('.editorNote,.edge.editorial').count(),0)
    assert.equal(await p.locator('.edge.clue').count(),2)
    assert.doesNotMatch(await p.locator('#chips').innerText(),/Merged/)
    for(const n of [1,300]){
      const d={version:1,more:true,questions:[],grounds:[],relations:[]}
      for(let i=0;i<n;i++){
        d.questions.push({id:'q'+i,text:'Long title </script> How do we learn new things? '+i,
          tags:i%3?['Group'+i%15]:[],source:'he_asked',lines:[]})
        if(i)d.relations.push({from:'q'+i,to:'q'+(i-1),kind:'follows'})
      }
      const out=save(d,join(tmp,String(n)),'en')
      await p.goto(pathToFileURL(out).href)
      assert.equal(await p.locator('.node').count(),n)
      assert.match(await p.locator('#count').innerText(),/partial/)
      await p.locator('#search').fill('q0')
      await p.locator('#search').press('Enter')
      assert.equal(await p.locator('h1').innerText(),d.questions[0].text)
      assert.deepEqual(errors,[])
      console.log('PASS standalone',n)
    }
    await p.close()
  }finally{rmSync(tmp,{recursive:true,force:true})}
}finally{await browser.close()}
