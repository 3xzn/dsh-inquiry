import {readFileSync} from 'node:fs'

const file=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const template=()=>file('index.html')
export function demo() {
  return JSON.parse(template().match(/<script id="data" type="application\/json">([\s\S]+?)<\/script>/)[1])
}

export function renderAtlas(data,lang='zh'){
  return template().replace(/(<script id="data" type="application\/json">)[\s\S]*?<\/script>/,
    (_,head)=>head+JSON.stringify({...data,lang}).replaceAll('<','\\u003c')+'</script>')
    .replace('<link rel="stylesheet" href="atlas.css">',()=>'<style>'+file('atlas.css')+'</style>')
    .replace(/<script src="(map|sidebar|viewer)\.js"><\/script>/g,(_,name)=>'<script>'+file(name+'.js')+'</script>')
}
