// Create a local compatibility build from a freshly extracted release candidate.
// Keep legacy delegation out of the primary tarball and the 0.4 loader.
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs'
import {join,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
const dir=process.argv[2]
if(!dir||!isAbsolute(dir)||!existsSync(join(dir,'runtime-core/compat/live.js'))||
   existsSync(join(dir,'compat/dsh03.yml'))||existsSync(join(dir,'.git')))throw Error('Use an unpacked candidate')
const file=join(dir,'package.json')
const pkg=JSON.parse(readFileSync(file))
if(pkg.name!=='dsh-inquiry'||pkg.version!=='1.8.0-rc.1')throw Error('Wrong version')
pkg.version='1.8.0-rc.1.dsh03'
pkg.engines.dsh='>=0.3.0-rc.3 <0.4.0-0'
delete pkg.scripts.prepack
pkg.private=true
copyFileSync(fileURLToPath(new URL('../compat/dsh03.yml',import.meta.url)),join(dir,'cordis.patch.yml'))
for(const file of ['README.md','README.zh-CN.md']){
  const path=join(dir,file)
  writeFileSync(path,readFileSync(path,'utf8').replaceAll('1.8.0-rc.1',pkg.version).replaceAll('0.4.0-rc.1','0.3.0-rc.3'))
}
writeFileSync(file,JSON.stringify(pkg,null,2)+'\n')
