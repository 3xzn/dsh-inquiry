import {readFileSync,cpSync,rmSync,existsSync,lstatSync} from 'node:fs'
import {join,isAbsolute,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=process.env.INQUIRY_CORE_DIR
const out=fileURLToPath(new URL('../runtime-core',import.meta.url))
if(!root||!isAbsolute(root))throw Error('Set INQUIRY_CORE_DIR to the trusted Inquiry Core checkout')
const pkg=JSON.parse(readFileSync(join(root,'package.json')))
if(pkg.name!=='inquiry-core'||pkg.version!=='0.6.0-dev.7'||!pkg.exports['./compat/live'])throw Error('Wrong Inquiry Core')
if(existsSync(out)&&!lstatSync(out).isDirectory())throw Error('Unsafe target')
rmSync(out,{recursive:true,force:true})
cpSync(join(root,'core'),out,{recursive:true,filter:path=>{
  const stat=lstatSync(path)
  return stat.isDirectory()||stat.isFile()&&path.endsWith('.js')&&basename(path)!=='trial.js'
}})
const license=readFileSync(join(root,'LICENSE'))
if(!license.equals(readFileSync(new URL('../LICENSE',import.meta.url))))throw Error('Core license mismatch')
cpSync(join(root,'LICENSE'),join(out,'LICENSE'))
await import('../runtime.js')
