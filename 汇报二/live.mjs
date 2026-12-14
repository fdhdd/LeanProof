import {randomUUID} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import {installModelSelection} from '@deepseek-ai/dsh-agent'
import path from 'node:path'
export const inject=['agents','agentPresets','agentDefaultModel','agentLoop','tools']
export function apply(ctx,{work}){
const run=async()=>{
const sessionId='lp2-'+randomUUID()
const report={sessionId,started:new Date(),calls:[],pass:false}
const save=()=>writeFile(path.join(work,'evidence.json'),JSON.stringify(report,null,2))
try{
await ctx.loader.await()
const preset=(await ctx.agentPresets.list()).find(p=>p.id==='leanproof2')
if(!preset||preset.broken)throw Error('preset failed '+preset?.broken)
const {provider,model}=ctx.agentDefaultModel.currentSelection()
report.provider=provider;report.model=model
console.log('LP2 model',model)
const handle=await ctx.agents.create({sessionId,agentOptions:{provider,model},meta:{cwd:work,agentPreset:'leanproof2'},setup:async c=>{installModelSelection(c);await ctx.agentPresets.mount(c,'leanproof2')}})
const agent=handle.agent
ctx.on('tools/result',(exec,r)=>{
if(exec.agent?.id!==agent.id||!exec.name.startsWith('lean_'))return
const v=r.value
report.calls.push({tool:exec.name,args:exec.arguments,status:v?.status,changed:v?.changed,recheck:v?.recheck,verified:v?.verificationPassed,diagnostics:v?.diagnostics?.map(d=>d.message),callId:exec.callId})
console.log('LP2 tool',exec.name,v?.status)
})
ctx.on('agent/error',({agent:a,error})=>{if(a===agent)report.error=String(error?.message??error).replace(/(token|key|bearer)\s*[:= ]\s*\S+/gi,'[hidden]').slice(0,180)})
const file=path.join(work,'Showcase.lean')
report.before=await readFile(file,'utf8')
await save()
report.prompt='请实际调用 lean_check 检查 Showcase.lean。该文件第一行是 theorem demo_add (n : Nat) : n + 0 = n := by，第二行是 exact True.intro。先用 lean_goal 查询第 2 行并根据目标自行拟定关键词调用 lean_search 搜索合适定理，再自己选择正确证明，用 lean_repair 提交单行 proof，不能修改命题或用占位符。保存后必须再次调用 lean_check，然后 lean_verify 和 lean_build，最后简述结果。每步最多重试一次。'
agent.followup({id:randomUUID(),role:'user',source:{kind:'user'},content:[{type:'text',text:report.prompt}]})
await agent.whenIdle()
report.after=await readFile(file,'utf8')
const steps=report.calls.map(c=>c.tool+'/'+c.status)
let pos=-1
report.pass=report.before!==report.after&&['lean_check/compilation_failed','lean_repair/success','lean_check/success','lean_verify/verified','lean_build/success'].every(step=>(pos=steps.indexOf(step,pos+1))>=0)
}catch(e){report.error=String(e).slice(0,190)}
finally{await save();console.log('LP2 DONE',report.pass,report.error?'error':'',path.basename(work))}
}
setTimeout(()=>void run(),2000)
}
