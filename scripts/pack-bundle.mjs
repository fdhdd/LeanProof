import {copyFileSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import path from 'node:path'
const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const src='汇报二'
execFileSync(process.execPath,['node_modules/typescript/bin/tsc','-p',src],{stdio:'inherit'})
mkdirSync('reports',{recursive:true})
mkdirSync('downloads',{recursive:true})
const stage=mkdtempSync(path.resolve('reports/pack-'))
for(const folder of ['lib','demo'])mkdirSync(path.join(stage,folder))
const copy=(from,to)=>copyFileSync(from,path.join(stage,to))
for(const f of ['package.json','index.js','cordis.patch.yml','README.md'])copy('bundle/'+f,f)
for(const f of ['plugin','checker','diagnostics','extras','tool-output'])copy(src+'/dist/'+f+'.js','lib/'+f+'.js')
for(const f of ['lakefile.toml','lean-toolchain','Valid.lean','Failure.lean','Success.lean','Placeholder.lean','Goal.lean'])copy(src+'/demo/'+f,'demo/'+f)
writeFileSync(path.join(stage,'demo/Showcase.lean'),'theorem demo_add (n : Nat) : n + 0 = n := by\n  exact True.intro\n')
copy(src+'/index.jsonl','index.jsonl')
const [pkg]=JSON.parse(execFileSync(process.execPath,[process.env.npm_execpath,'pack','--ignore-scripts','--json','--pack-destination',path.resolve('downloads')],{cwd:stage,encoding:'utf8'}))
const hash=createHash('sha256').update(readFileSync('downloads/'+pkg.filename)).digest('hex')
writeFileSync('downloads/'+pkg.filename+'.sha256',hash+'  '+pkg.filename+'\n')
console.log(pkg.filename,hash)
