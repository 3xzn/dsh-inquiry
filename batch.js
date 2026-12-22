import { tr } from './language.js'

// The model already receives each writer's schema. Reuse those exact constraints
// here rather than sending a second copy inside every batch item.
function validate(schema, value, key) {
  const fail = () => { throw Error(tr('参数无效 ', 'Invalid field ') + key) }
  if (schema.enum && !schema.enum.includes(value)) fail()
  switch (schema.type) {
    case 'object':
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail()
      if (schema.additionalProperties===true) break // args are checked against the selected writer below
      for (const field of schema.required ?? []) if (!Object.hasOwn(value,field)) fail()
      for (const [field,item] of Object.entries(value)) {
        if (!Object.hasOwn(schema.properties,field)) fail()
        validate(schema.properties[field],item,field)
      }
      break
    case 'array':
      if (!Array.isArray(value)) fail()
      for (const item of value) validate(schema.items,item,key)
      break
    case 'integer': if (!Number.isInteger(value)) fail(); break
    case 'string': if (typeof value !== 'string') fail(); break
    default: fail()
  }
}

function resolveIds(args, ids) {
  const ref = id => {
    if (!id.startsWith('$')) return id
    const value = ids[Number(id.slice(1))-1]
    if (!/^\$[1-9]\d*$/.test(id) || !value) throw Error(tr('无效的前项引用 ', 'Invalid earlier ID ') + id)
    return value
  }
  const out = {...args}
  for (const k of ['questionId','answerEventId','sourceEvent','answerTo','follows']) {
    if (out[k]) out[k] = ref(out[k])
  }
  if (Array.isArray(out.grounds)) out.grounds = out.grounds.map(g=>({...g,id:ref(g.id)}))
  if (out.links) out.links = out.links.map(link=>typeof link==='string'
    ? ref(link) : {...link,toLineId:ref(link.toLineId)})
  return out
}

export function buildBatch(mem, writers) {
  const parameters = {type:'object',additionalProperties:false,required:['ops'],properties:{
    ops:{type:'array',minItems:1,maxItems:24,items:{
      type:'object',additionalProperties:false,required:['tool','args'],properties:{
        tool:{type:'string',enum:['record','ground','line']},
        args:{type:'object',additionalProperties:true},
      },
    }},
  }}
  return {
    name: 'inquiry_batch',
    description:tr(
      '一次新增多条，失败全撤。args 沿用 inquiry_record（限 event）、inquiry_ground、inquiry_line（限 add），禁 supersedes。ID 可用 $1、$2 指前项序号，如 questionId:"$1",grounds:[{id:"$3"}]。原话照录。',
      'Atomic additions. Use inquiry_record (event only), inquiry_ground or inquiry_line (add only) args without supersedes. Reference earlier IDs by position, e.g. questionId:"$1",grounds:[{id:"$3"}]. Preserve quotes.'),
    parameters,
    output:{
      schema:{type:'object',additionalProperties:false,required:['ids'],properties:{ids:{type:'array',items:{type:'string'}}}},
      render:(_,result)=>[{type:'text',text:result.ids.map((id,i)=>'$'+(i+1)+'='+id).join('\n')}],
    },
    execute:async (input,exec)=>{
      if (!Array.isArray(input?.ops) || input.ops.length<1 || input.ops.length>24) {
        throw Error(tr('需要 1–24 项', 'Expected 1–24 operations'))
      }
      validate(parameters,input,'ops')
      return mem.addTogether(()=>{
        const ids=[]
        for (const {tool,args} of input.ops) {
          try {
            const writer=writers[tool]
            validate(writer.parameters,args,tool)
            if (Object.hasOwn(args,'supersedes') || (tool==='record' && args.kind!=='event')
                || (tool==='line' && args.action!=='add')) {
              throw Error(tr('仅限新增事件、根据和理解线','Only new events, grounds and lines'))
            }
            const {id}=writer.execute(resolveIds(args,ids),exec)
            if (!id) throw Error(tr('缺少编号','Missing ID'))
            ids.push(id)
          } catch (error) {
            throw Error(tr('整批已撤销，检查 ','Batch rolled back, check ')+'$'+(ids.length+1)+' '+error.message)
          }
        }
        return {ids}
      })
    },
  }
}
