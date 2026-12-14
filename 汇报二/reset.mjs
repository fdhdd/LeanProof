import {mkdir,readFile,copyFile,writeFile} from 'node:fs/promises'
import {header} from './dist/extras.js'
const file=new URL('./demo/Showcase.lean',import.meta.url)
await mkdir(new URL('./reports/',import.meta.url),{recursive:true})
const original=await readFile(file,'utf8')
const initial=header+'\n  exact True.intro\n'
if(original!==initial){
  const backup=new URL('./reports/before-reset-'+Date.now()+'.lean',import.meta.url)
  await copyFile(file,backup)
  await writeFile(file,initial)
}
console.log('Showcase.lean reset. Expected first check: compilation_failed.')
