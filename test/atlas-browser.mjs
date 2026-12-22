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
    assert.equal(await p.locator('#list button').count(),7)
    assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
    if(process.env.ATLAS_PREVIEW)await p.screenshot({path:join(process.env.ATLAS_PREVIEW,width+'.png')})
    await p.locator('#net g').first().click()
    assert.match(await p.locator('article').innerText(),/不再成立/)
    await p.locator('#back').click()
    await p.locator('#ground').click()
    assert.equal(await p.locator('#net g[aria-label^=根据]').count(),0)
    await p.locator('#mode').selectOption('3')
    assert.equal(await p.locator('#list button').count(),4)
    await p.locator('#mode').selectOption('0')
    await p.locator('#search').fill('拍频')
    assert.ok(await p.locator('#list button').count()>0)
    await p.locator('#lang').click()
    assert.match(await p.locator('#count').innerText(),/Sample/)
    assert.deepEqual(errors,[])
    console.log('PASS',width)
    await p.close()
  }
}finally{await browser.close()}
