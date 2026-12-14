import {spawn} from 'node:child_process'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=path.join(root,'materials/demo')
await mkdir(directory,{recursive:true})
const started=performance.now()
const events=[]
const output=text=>{
 const normalized=text.replace(/\r?\n/g,'\r\n')
 events.push([Number(((performance.now()-started)/1000).toFixed(3)),'o',normalized])
 process.stdout.write(text)
}
output('LeanProof Day 3 - actual terminal execution record\n')
output('Offline scripted model; real DSH Agent and Lean4; explicit proof edit. Not a DSH client screen recording.\n\n')
output('$ node scripts/verify-day3-agent.mjs\n')
const child=spawn(process.execPath,['scripts/verify-day3-agent.mjs'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']})
child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8')
child.stdout.on('data',output);child.stderr.on('data',output)
const timer=setTimeout(()=>child.kill(),120000)
let code
try{code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)})}
finally{clearTimeout(timer)}
output(`\nProcess exit: ${code}\n`)
if(code===0){
 const report=JSON.parse(await readFile(path.join(root,'reports/day3/repeat-and-host-controls.json'),'utf8'))
 await writeFile(path.join(directory,'recorded-results.json'),JSON.stringify(report,null,2))
 output('\nActual result excerpt from this run:\n')
 const failed=report.rounds[0].outcomes.find(x=>x.label==='failure').result.value
 output(JSON.stringify({status:failed.status,exitCode:failed.exitCode,diagnostics:failed.diagnostics},null,2)+'\n')
 output('\nProof edit: exact True.intro -> rfl; target remains 1 + 1 = 2.\n')
 output('Client integration and live-model autonomous repair are not covered by this recording.\n')
}
const header={version:2,width:120,height:32,timestamp:Math.floor(Date.now()/1000),title:'LeanProof Day 3 actual execution',env:{TERM:'xterm-256color'}}
await writeFile(path.join(directory,'LeanProof-Day3.cast'),[header,...events].map(x=>JSON.stringify(x)).join('\n')+'\n')
await writeFile(path.join(directory,'terminal-transcript.txt'),events.map(x=>x[2]).join(''))
await writeFile(path.join(directory,'recording-metadata.json'),JSON.stringify({recordedAt:new Date().toISOString(),
 command:'node scripts/verify-day3-agent.mjs',exitCode:code,durationSeconds:events.at(-1)[0],
 mode:'actual-terminal-process-output',model:'offline-scripted-provider',autonomousRepair:false,clientScreenRecording:false},null,2))
if(code!==0)process.exit(code??1)
console.log('Actual terminal record saved to materials/demo/LeanProof-Day3.cast')
