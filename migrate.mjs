// Operator-only offline commands. No default library and no in-place upgrade.
import {join,isAbsolute} from 'node:path'
import {existsSync} from 'node:fs'
import {migrateLive,recoverLive,openLive} from './runtime-core/compat/live.js'
import {SCHEMA} from './memory.js'
import {feedbackProjection} from './core-feedback.js'
const [op,input,output,confirmation,...rest]=process.argv.slice(2)
if(!rest.length&&op==='copy-v6'&&confirmation==='COPY'&&isAbsolute(input)&&isAbsolute(output)){
  const {path,base,hash,report}=await migrateLive({source:input,directory:output})
  console.log(JSON.stringify({path,base,hash,mapped:report.mapped.length,unresolved:report.unresolved.length}))
}else if(!rest.length&&op==='recover'&&isAbsolute(input)&&isAbsolute(output)&&/^[a-f0-9]{64}$/.test(confirmation)){
  console.log(JSON.stringify(await recoverLive({path:join(input,'learn.db'),base:join(input,'backup-v6.db'),
    hash:confirmation,directory:output})))
}else if(!rest.length&&op==='reset'&&isAbsolute(input)&&existsSync(input)&&output==='DELETE-ALL'&&!confirmation){
  const library=openLive({path:input,schema:SCHEMA})
  try{
    const store=library.openStore({projection:feedbackProjection})
    try{store.bind(library);await store.reset()}finally{store.close()}
  }finally{library.close()}
  console.log('Reset complete. External files and backups are unchanged.')
}else throw Error('See docs/CORE.md for the offline operator commands')
