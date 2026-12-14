import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { readFileSync } from 'node:fs'
import { readFile, realpath, rename, writeFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { runLake, checkFile } from './checker.js'
import type { Config } from './plugin.js'

export const header = 'theorem demo_add (n : Nat) : n + 0 = n := by'
const output = {schema:{type:'object',additionalProperties:true,properties:{status:{type:'string',required:true}}} as const,
  render: (_:unknown, v:unknown) => [{type:'text' as const,text:JSON.stringify(v,null,2).slice(0,6500)}]}
const file = {type:'string',required:true,description:'Project-relative .lean file, for example Showcase.lean'} as const
const index: {name:string,type:string}[] = readFileSync(new URL('../index.jsonl', import.meta.url),'utf8')
  .trim().split(/\r?\n/).map(row=>JSON.parse(row))
export function registerExtras(ctx:Context,c:Config,active:Map<AbortController,Promise<unknown>>,accepting:()=>boolean){
  const spec={cwd:c.projectDir,executable:c.lakeExecutable,timeoutMs:c.timeoutMs,maxOutputBytes:c.maxOutputBytes}
  const lean=(text:string,s:AbortSignal)=>runLake(spec,['env','lean','--stdin'],s,text)
  let busy=false
  async function managed(signal:AbortSignal,job:(s:AbortSignal)=>Promise<{status:string}>,exclusive=false){
    signal.throwIfAborted()
    if(!accepting() || (exclusive && busy)) return {status:'busy'}
    if(exclusive) busy=true
    const ac=new AbortController()
    const forward=()=>ac.abort(signal.reason)
    signal.addEventListener('abort',forward,{once:true})
    const task=job(ac.signal)
    active.set(ac,task)
    try { const result=await task; ac.signal.throwIfAborted(); return result }
    catch(e){ ac.signal.throwIfAborted(); return {status:'execution_error',message:String(e)} }
    finally {active.delete(ac);signal.removeEventListener('abort',forward);if(exclusive)busy=false}
  }
  async function source(f:string){
    if(path.isAbsolute(f)||!f.endsWith('.lean')) throw Error('Expected a relative .lean path')
    const target=await realpath(path.resolve(c.projectDir,f))
    const rel=path.relative(c.projectDir,target)
    if(path.isAbsolute(rel)||rel.startsWith('..')) throw Error('Outside configured project')
    return (await readFile(target,'utf8')).replace(/\r\n/g,'\n')
  }
  async function verify(text:string,s:AbortSignal){
    const targetUnchanged=text.split('\n')[0]===header
    const nonce=randomUUID()
    const r=await lean(text+'\n#eval "'+nonce+'"\n#print axioms demo_add\n',s)
    const lines=r.stdout.split(nonce)
    const report=lines.length===2 ? lines[1].trim().replace(/^"\s*/,'') : ''
    const match=/^'demo_add' depends on axioms: \[([^\]]*)\]$/.exec(report)
    const axioms=match?match[1].split(',').map(a=>a.trim()):[]
    const audited=!!match||report==="'demo_add' does not depend on any axioms"
    const unexpected=axioms.filter(a=>!['propext','Classical.choice','Quot.sound'].includes(a))
    const placeholderDetected=axioms.includes('sorryAx')||r.diagnostics.some(d=>d.severity==='warning'&&/\bsorry\b/.test(d.message))
    const compilationPassed=r.status==='success'
    const verificationPassed=compilationPassed&&targetUnchanged&&audited&&!placeholderDetected&&!unexpected.length
    return {status:verificationPassed?'verified':compilationPassed?'rejected':r.status,
      verificationPassed,compilationPassed,targetUnchanged,placeholderDetected,audited,axioms,unexpected,
      expectedHeader:header,diagnostics:r.diagnostics,detail:compilationPassed?report:r.message}
  }
  ctx.tools.register(defineTool({name:'lean_verify',description:'Strict acceptance for the fixed demo_add exercise only. Compare its first line and audit axioms, sorry and admit.',
    parameters:{filePath:file},output,execute:(a,e)=>managed(e.signal,async s=>verify(await source(a.filePath),s))}))
  ctx.tools.register(defineTool({name:'lean_build',description:'Run lake build for configured default project targets. Does not check unrelated files.',
    parameters:{},output,execute:(_,e)=>managed(e.signal,async s=>{
      const r=await runLake({...spec,timeoutMs:60000},['build'],s)
      return {status:r.status==='compilation_failed'?'build_failed':r.status,exitCode:r.exitCode,
        durationMs:r.durationMs,log:(r.stdout+'\n'+r.stderr).trim().slice(-3500),cleanupError:r.cleanupError}
    },true)}))
  ctx.tools.register(defineTool({name:'lean_search',description:'Offline theorem name substring search, Lean 4.35.0 core namespaces. Search by a substring of a theorem name.',
    parameters:{query:{type:'string',required:true}},output,execute:async a=>{
      const q=a.query.trim().toLowerCase()
      if(!q)return {status:'invalid_query',results:[],total:0}
      const hits=index.filter(x=>x.name.toLowerCase().includes(q)).sort((a,b)=>a.name.length-b.name.length||a.name.localeCompare(b.name))
      return {status:hits.length?'success':'no_matches',total:hits.length,results:hits.slice(0,8)}
    }}))
  ctx.tools.register(defineTool({name:'lean_goal',description:'Show local context and goals BEFORE a standalone indented tactic line (1-based). Use Showcase.lean line 2 or Goal.lean line 3.',
    parameters:{filePath:file,line:{type:'integer',required:true}},output,execute:(a,e)=>managed(e.signal,async s=>{
      const lines=(await source(a.filePath)).split('\n')
      const pos=a.line-1, indent=lines[pos]?.match(/^( +)(?=\S)/)?.[1]
      if(!indent)return {status:'invalid_position',message:'Choose an indented tactic line, counted from 1.'}
      const tag=randomUUID()
      lines.splice(pos,0,indent+'trace "'+tag+'"',indent+'trace_state',indent+'trace "'+tag+'"')
      const r=await lean(lines.join('\n'),s)
      const goal=r.stdout.split(tag)[1]?.trim()
      return goal?.includes('⊢')?{status:'success',line:a.line,goal}:{status:r.status==='timeout'?'timeout':'goal_unavailable',detail:r.stdout.slice(0,700)||r.message}
    })}))
  ctx.tools.register(defineTool({name:'lean_repair',description:'Only edit the one proof line in Showcase.lean. Supply one Lean tactic: exact, apply, rfl, simp or decide. Checks the candidate before saving, then rechecks the saved file. No other files allowed.',
    parameters:{proof:{type:'string',required:true}},output,execute:(a,e)=>managed(e.signal,async s=>{
      const proof=a.proof.trim()
      if(!/^(?:rfl|simp|decide|exact [A-Za-z0-9_. ()]+|apply [A-Za-z0-9_.]+)$/.test(proof)||proof.length>160)return {status:'unsupported_tactic'}
      const f='Showcase.lean', dest=path.join(c.projectDir,f),old=await source(f)
      if(old.trimEnd().split('\n').length!==2||!old.startsWith(header+'\n  '))return {status:'unexpected_source'}
      const candidate=header+'\n  '+proof+'\n'
      const audit=await verify(candidate,s)
      if(!audit.verificationPassed)return {...audit,status:'candidate_rejected'}
      const tmp=dest+'.'+randomUUID()+'.tmp'
      try{
        await writeFile(tmp,candidate,{flag:'wx'})
        if(await source(f)!==old)return {status:'file_changed'}
        s.throwIfAborted()
        await rename(tmp,dest)
      } finally {await unlink(tmp).catch(()=>{})}
      const r=await checkFile({projectDir:c.projectDir,filePath:f,timeoutMs:c.timeoutMs},{signal:s,executable:c.lakeExecutable,maxOutputBytes:c.maxOutputBytes})
      return {status:r.status,oldProof:old.split('\n')[1],newProof:proof,changed:old!==candidate,recheck:r.status,exitCode:r.exitCode}
    },true)}))
}

