import {randomUUID} from 'node:crypto'
import {readFile,writeFile,mkdir,copyFile,mkdtemp} from 'node:fs/promises'
import assert from 'node:assert/strict'
import path from 'node:path'
import * as plugin from './dist/plugin.js'
export const inject=['tools']
export async function apply(ctx){
await mkdir("reports",{recursive:true})
const dir=await mkdtemp(path.resolve('reports/test-'))
for(const f of ['lakefile.toml','lean-toolchain','Valid.lean','Failure.lean','Goal.lean','Placeholder.lean'])await copyFile('demo/'+f,path.join(dir,f))
const initial=pluginHeader()+'\n  exact True.intro\n'
function pluginHeader(){return 'theorem demo_add (n : Nat) : n + 0 = n := by'}
await writeFile(path.join(dir,'Showcase.lean'),initial)
await writeFile(path.join(dir,'Changed.lean'),initial.replace('n + 0','n').replace('exact True.intro','rfl'))
await writeFile(path.join(dir,'Admit.lean'),initial.replace('exact True.intro','admit'))
const fiber=ctx.plugin(plugin,{projectDir:dir,timeoutMs:30000})
await fiber.await()
const log=[]
const call=async(name,args,status)=>{
const batch=await ctx.tools.execute({signal:new AbortController().signal,calls:[{type:'tool-call',id:randomUUID(),name,arguments:JSON.stringify(args)}]})
const r=batch.results[0].result
log.push({name,args,result:r.value??r.content})
await writeFile('reports/tests.json',JSON.stringify(log,null,2))
console.log(name,JSON.stringify(args),r.value?.status)
assert.equal(r.value?.status,status,JSON.stringify(r).slice(0,900))
return r.value
}
try{
const f={filePath:'Showcase.lean'}
await call('lean_check',f,'compilation_failed')
await call('lean_build',{},'build_failed')
assert.match((await call('lean_goal',{...f,line:2},'success')).goal,/⊢ n \+ 0 = n/)
assert.match((await call('lean_goal',{filePath:'Goal.lean',line:3},'success')).goal,/⊢ q/)
await call('lean_goal',{...f,line:88},'invalid_position')
assert.ok((await call('lean_search',{query:'Nat.add_zero'},'success')).results.some(x=>x.name==='Nat.add_zero'))
await call('lean_search',{query:'zzzNotATheorem'},'no_matches')
await call('lean_check',{filePath:'Placeholder.lean'},'success')
for(const filePath of ['Placeholder.lean','Admit.lean'])assert.ok((await call('lean_verify',{filePath},'rejected')).placeholderDetected)
await call('lean_verify',{filePath:'Valid.lean'},'verified')
await call('lean_verify',{filePath:'Changed.lean'},'rejected')
await call('lean_verify',{filePath:'../Valid.lean'},'execution_error')
await call('lean_repair',{proof:'exact True.intro'},'candidate_rejected')
assert.equal(await readFile(path.join(dir,f.filePath),'utf8'),initial)
await call('lean_repair',{proof:'exact Nat.add_zero n'},'success')
await call('lean_check',f,'success')
await call('lean_verify',f,'verified')
await call('lean_build',{},'success')
console.log('SUITE PASS',log.length)
}finally{await fiber.dispose()}
}
