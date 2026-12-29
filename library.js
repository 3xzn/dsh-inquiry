import { tr, withLanguage } from './language.js'
// Public read model. Never expose the SQLite handle or select private profile columns.
import { topics } from './topics.js'
import { DatabaseSync } from 'node:sqlite'

export const graphKinds = ['utterance','question','answer','observation','totalization','source','line','ground','set','material']
const projection = `
WITH nodes(id, kind, at, session, object, raw, context, status, label, searchable) AS (
  SELECT id,kind,at,session_id,object,domains,object||' '||question||' '||intent||' '||quote,'',
    coalesce(nullif(question,''),nullif(result,''),nullif(quote,''),nullif(response,''),object),
    object_type||' '||intent||' '||form||' '||situation||' '||question||' '||quote||' '||
    grounds||' '||connection||' '||result||' '||response||' '||open
  FROM events
  UNION ALL
  SELECT l.id,'line',l.at,a.session_id,q.object,q.domains,q.object||' '||q.question||' '||q.intent||' '||q.quote,l.status,
    coalesce(nullif(l.result,''),nullif(l.connection,''),nullif(l.open,''),q.question),
    q.question||' '||l.result||' '||l.connection||' '||l.open||' '||l.note
  FROM understandings l JOIN events q ON q.id=l.question_id JOIN events a ON a.id=l.answer_event_id
  UNION ALL SELECT id,'ground',at,'','','[]','',status,content,content||' '||source||' '||note FROM grounds
  UNION ALL SELECT id,'set',at,session_id,'','[]','','',name,name||' '||note FROM question_sets
  UNION ALL SELECT id,'material',at,'','',domains,'','',title,title||' '||usage||' '||caveats FROM materials
),
edges(src,dst,kind,note,ref) AS (
  SELECT id,source_event,'quoted_from','','' FROM events WHERE source_event<>''
  UNION ALL SELECT id,follows,'follows','','' FROM events WHERE follows<>''
  UNION ALL SELECT id,answer_to,'answers','','' FROM events WHERE answer_to<>''
  UNION ALL SELECT id,supersedes,'supersedes','','' FROM events WHERE supersedes<>''
  UNION ALL SELECT id,question_id,'explains','','' FROM understandings
  UNION ALL SELECT id,answer_event_id,'draws_from','','' FROM understandings
  UNION ALL SELECT id,supersedes,'supersedes','','' FROM understandings WHERE supersedes<>''
  UNION ALL SELECT id,source_event,'cites','','' FROM grounds WHERE source_event<>''
  UNION ALL SELECT id,supersedes,'supersedes','','' FROM grounds WHERE supersedes<>''
  UNION ALL SELECT line_id,ground_id,'uses',note,role FROM understanding_grounds
  UNION ALL SELECT from_line,to_line,kind,note,id FROM line_links
  UNION ALL SELECT set_id,question_id,'contains',note,CAST(ord AS TEXT) FROM question_set_items
)`

const details = {
  line: 'SELECT question_id,answer_event_id,connection,result,open,note,source,legacy,span_start,span_end FROM understandings WHERE id=?',
  ground: 'SELECT kind,content,source,note FROM grounds WHERE id=?',
  set: 'SELECT name,note,updated_at FROM question_sets WHERE id=?',
  material: 'SELECT title,usage,reliability,caveats FROM materials WHERE id=?',
  event: 'SELECT question,quote,quote_start,quote_end,intent,object_type,source_kind,form,situation,response,grounds,connection,result,open,message_id FROM events WHERE id=?',
}
function integer(val, fallback, min=0, max=Number.MAX_SAFE_INTEGER) {
  if (val == null || val === '') return fallback
  const num=Number(val)
  if (!Number.isSafeInteger(num) || num<min || num>max) throw new Error(tr('分页或时间参数超出范围', "Pagination or time value out of range"))
  return num
}

export function graphParameters() {
  return {
  id:{type:'string',description:tr('单个节点编号，包含与它相连的边', "Node ID including incident edges")},
  neighborOf:{type:'string',description:tr('只取该节点直接相连的其他节点，双向查找', "Immediate neighbors in either direction")},
  kind:{type:'string',enum:graphKinds}, sessionId:{type:'string'}, object:{type:'string'}, domain:{type:'string'},
  primaryDomain:{type:'string',description:tr('只查以此为归组主标签的节点', "Filter by primary grouping tag")},
  query:{type:'string',description:tr('空格分隔的多个词需同时出现', "Match every space-separated term")},
  setId:{type:'string',description:tr('指定问题集的成员', "Members of a question set")},
  from:{type:'integer'}, to:{type:'integer'}, detail:{type:'string',enum:['summary','full']},
  limit:{type:'integer',minimum:1,maximum:100}, offset:{type:'integer',minimum:0},
  edgeOffset:{type:'integer',minimum:0},
}

}
export const graphParams = graphParameters()

const initialized = new WeakSet()
export function readGraph(db, input={}) {
  if (!initialized.has(db)) {
    db.function('inquiry_domains',{deterministic:true},(raw,context)=>JSON.stringify(topics(raw,context).domains))
    initialized.add(db)
  }
  const clauses=[], args=[]
  const add=(sql,...values)=>{clauses.push(sql);args.push(...values)}
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(graphParams,key)) throw new Error(tr('未知查询参数 ', "Unknown query parameter ")+key)
    if (graphParams[key].type==='string' && (typeof input[key]!=='string' || input[key].length>500)) throw new Error(tr('无效的查询值', "Invalid query value"))
  }
  const {id,neighborOf,kind,sessionId,domain,object,setId,detail='summary'}=input
  if (!['full','summary'].includes(detail) || (kind && !graphKinds.includes(kind))) throw new Error(tr('不支持的节点类型或详略', "Unsupported node kind or detail level"))
  if (id) add('id=?',id)
  if (kind) add('kind=?',kind)
  if (sessionId) add('session=?',sessionId)
  if (object) add('object=?',object)
  if (domain) add('EXISTS(SELECT 1 FROM json_each(inquiry_domains(nodes.raw,nodes.context)) WHERE value=? COLLATE NOCASE)',domain)
  if (input.primaryDomain) add("json_extract(inquiry_domains(raw,context),'$[0]')=? COLLATE NOCASE",input.primaryDomain)
  if (setId) add('id IN (SELECT question_id FROM question_set_items WHERE set_id=?)',setId)
  if (neighborOf) add('id IN (SELECT dst FROM edges WHERE src=? UNION SELECT src FROM edges WHERE dst=?)',neighborOf,neighborOf)
  if (input.from!=null) add('at>=?',integer(input.from,0))
  if (input.to!=null) add('at<?',integer(input.to,Number.MAX_SAFE_INTEGER))
  const terms=(input.query??'').trim().split(/\s+/u).filter(Boolean)
  if (terms.length>16) throw new Error(tr('请使用不超过 16 个关键词', "Use at most 16 keywords"))
  for (const term of terms) add("instr(lower(object||' '||inquiry_domains(raw,context)||' '||searchable),lower(?))>0",term)
  const limit=integer(input.limit,25,1,100), offset=integer(input.offset,0), edgeOffset=integer(input.edgeOffset,0)
  const where=clauses.length?' WHERE '+clauses.join(' AND '):''
  const own=!db.isTransaction
  if (own) db.exec('BEGIN')
  try {
    const page=db.prepare(projection+` SELECT id,kind,at,session AS sessionId,object,raw,context,status,substr(label,1,180) AS label
      FROM nodes`+where+' ORDER BY at DESC,id ASC LIMIT ? OFFSET ?').all(...args,limit+1,offset)
    const stmts=new Map()
    const nodes=page.slice(0,limit).map(row=>{
      const {raw,context,...rest}=row
      const node={...rest,...topics(raw,context)}
      if (detail==='full') {
        const sql=details[row.kind]??details.event
        if (!stmts.has(sql)) stmts.set(sql,db.prepare(sql))
        node.data=stmts.get(sql).get(row.id)
      }
      return node
    })
    // Edges may leave the current page. Resolve the other end by id instead of silently dropping it.
    const edges=nodes.length ? db.prepare(projection+`,
      selected AS (SELECT value AS id FROM json_each(?))
      SELECT src AS "from",dst AS "to",kind,note,ref FROM edges
      WHERE src IN selected OR dst IN selected ORDER BY src,dst,kind,ref LIMIT 501 OFFSET ?`)
      .all(JSON.stringify(nodes.map(n=>n.id)),edgeOffset) : []
    return {version:1,nodes,edges:edges.slice(0,500),
      nextOffset:page.length>limit?offset+limit:null,nextEdgeOffset:edges.length>500?edgeOffset+500:null}
  } finally {
    if (own) db.exec('ROLLBACK')
  }
}

// Node clients must explicitly choose an existing database. No implicit migration, WAL change or creation.
export function openLibrary(path, { locale = 'zh', snapshot = false } = {}) {
  return withLanguage(locale, openReader, path, locale, snapshot)
}
function openReader(path, locale, snapshot) {
  const db=new DatabaseSync(path,{readOnly:true})
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000')
    // Start before schema validation so every page uses the same read view.
    if (snapshot === true) db.exec('BEGIN')
    const version=db.prepare('PRAGMA user_version').get().user_version
    const live=version===7&&db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='ic_live'").get()
      &&db.prepare("SELECT 1 FROM ic_space WHERE layout=7 AND protocol='0.6' AND owner='local'").get()
    if (version!==6&&!live) throw new Error(tr('只读接口需要 schema v6 或正式 v7，实际 v', "Read-only access requires schema v6 or live v7. Found v")+version)
    return {graph:options=>withLanguage(locale,readGraph,db,options),close:()=>db.close()}
  } catch (error) { db.close(); throw error }
}
