import {spawn} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,existsSync,copyFileSync,mkdtempSync} from 'node:fs'
import path from 'node:path'
const root=fileURLToPath(new URL('./',import.meta.url))
const project=path.resolve(root,'..')
const live=process.argv.includes('--live-test')
mkdirSync(path.join(root,'reports'), {recursive:true})
const work=live?mkdtempSync(path.join(root,'reports/live-')):path.join(root,'demo')
if(live)for(const f of ['lakefile.toml','lean-toolchain','Showcase.lean','Goal.lean','Placeholder.lean','Valid.lean','Success.lean','Failure.lean'])copyFileSync(path.join(root,'demo',f),path.join(work,f))
if(live)writeFileSync(path.join(work,'Showcase.lean'),'theorem demo_add (n : Nat) : n + 0 = n := by\n  exact True.intro\n')
const url=f=>pathToFileURL(path.join(root,f)).href
const entries=[{id:'preset-leanproof2',name:'@deepseek-ai/dsh-agent-preset',config:{id:'leanproof2',name:'汇报二 · LeanProof',description:'仅用 Lean 工具检查、查询、修正和构建演示项目',order:2,plugins:[
{id:'lp2-persona',name:'@deepseek-ai/dsh-persona',config:{prefix:'You are a Lean 4 tutor. Use actual LeanProof tools. Only lean_repair can change the exercise. Report tool results in Chinese. Never claim a failed check passed.'}},
{id:'lp2-tools',name:url('dist/plugin.js'),config:{projectDir:work,timeoutMs:30000,lakeExecutable:'lake'}}]}}]
if(live)entries.push({id:'lp2-real-test',name:url('live.mjs'),config:{work}})
const patch=path.join(live?work:root,live?'live.patch.yml':'web.patch.yml')
writeFileSync(patch,JSON.stringify([{insert:entries}],null,2))
const args=[path.join(project,'node_modules/@deepseek-ai/dsh/lib/bin.js'),'--profile','web','--patch',patch,'--port',live?'3189':'3082']
if(live)args.push('--no-open')
const server=spawn(process.execPath,args,{cwd:work,env:{...process.env,DSH_HOME:path.join(project,'.dsh-web-leanproof')},stdio:live?['ignore','pipe','pipe']:'inherit'})
if(live){
  const timer=setTimeout(()=>{console.log('Web verification timeout');server.kill()},170000)
  for(const stream of [server.stdout,server.stderr])stream.on('data',data=>{
    const t=data.toString()
    if(t.includes('dsh web:'))console.log('Web ready')
    for(const l of t.split('\n'))if(l.startsWith('LP2 '))console.log(l)
    if(t.includes('LP2 DONE')){clearTimeout(timer);server.kill()}
  })
  server.on('exit',()=>clearTimeout(timer))
}
server.on('exit',code=>{process.exitCode=code??0})
