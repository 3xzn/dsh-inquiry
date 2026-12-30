import assert from 'node:assert/strict'
import {join} from 'node:path'

export async function embeddedAtlas({page,click,seen,q,event}){
  await click('Atlas')
  const graph=page.frameLocator('iframe[title=Atlas]')
  const graphData=async()=>JSON.parse(await graph.locator('#data').textContent())
  await graph.locator('.node').first().waitFor()
  assert.deepEqual((await graphData()).questions.map(row=>row.id),[q.id])
  assert.equal(await page.locator('iframe[title=Atlas]').getAttribute('sandbox'),'allow-scripts')
  await graph.locator('[data-id="'+q.id+'"] .dot').click()
  await click('查看双方原文')
  await seen('这里一停顿我反而紧张，为什么？')
  await seen('试着听听这一拍的低音。')
  if(process.env.INQUIRY_SHOTS)await page.screenshot({path:join(process.env.INQUIRY_SHOTS,'embedded-atlas.png')})
  const added=event({kind:'question',question:'停顿在总谱中如何标记？',sourceKind:'he_asked'})
  const updated=page.waitForResponse(r=>r.url().includes('atlas=1'))
  await click('刷新')
  const response=await updated
  assert.equal((await response.json()).view.entries.length,2)
  await graph.locator('[data-id="'+added.id+'"]').waitFor()
  assert.equal((await graphData()).questions.length,2)
  assert.equal(await page.locator('.dsh-inquiry-original').count(),0)
  await click('返回列表')
  await seen(q.question)
  console.log('PASS scoped Atlas, originals and refresh')
}
