import assert from 'node:assert/strict'

export async function mobileFeedback(browser,root){
  const errors=[]
  const phone=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true,deviceScaleFactor:2})
  phone.on('pageerror',e=>errors.push(String(e)))
  phone.setDefaultTimeout(3500)
  try{
    await phone.goto(root)
    const actions=phone.locator('.dsh-inquiry-actions')
    const trigger=actions.getByRole('button',{name:'问学反馈 0/1'})
    await trigger.waitFor()
    await phone.addStyleTag({content:'.toolbar{display:flex;height:32px;align-items:center;overflow:hidden;transform:translateZ(0)}.toolbar button{min-height:44px!important}'})
    await actions.evaluate(el=>{
      const bar=document.createElement('div')
      bar.className='toolbar'
      el.before(bar)
      bar.append('复制　点赞　分享　',el,'　用量')
    })
    const tap=name=>phone.getByRole('button',{name,exact:true}).tap()
    const dialog=phone.getByRole('dialog')
    for(const width of [360,320,430]){
      await phone.setViewportSize({width,height:720})
      assert.equal(await actions.locator(':scope > button').count(),1)
      const r=await trigger.boundingBox(),bar=await phone.locator('.toolbar').boundingBox()
      assert(r.y>=bar.y&&r.y+r.height<=bar.y+bar.height&&r.x+r.width<=width)
      await trigger.tap()
      await dialog.waitFor()
      const b=await dialog.boundingBox()
      assert(b.x>=0&&b.x+b.width<=width&&b.y>=0&&b.y+b.height<=720&&b.width>=width-18)
      if(width===360){
        for(const name of ['认可','理解']){
          await tap(name)
          const pressed=dialog.locator('button[aria-pressed=true]').filter({hasText:name})
          await pressed.waitFor()
          await pressed.tap()
          await pressed.waitFor({state:'hidden'})
        }
      }
      await tap('关闭')
      await dialog.waitFor({state:'hidden'})
    }
    assert.deepEqual(errors,[])
    console.log('PASS mobile toolbar bounds, feedback, undo and dismiss at 320/360/430px')
  }finally{await phone.close()}
}
