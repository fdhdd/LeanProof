import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=path.join(root,'reports/day3')
mkdirSync(directory,{recursive:true})
const steps=[
 ['build',['node_modules/typescript/bin/tsc','-p','tsconfig.json']],
 ['tests',['--test','--test-reporter=tap','--test-concurrency=1','tests/checker.test.mjs','tests/diagnostics.test.mjs','tests/plugin.test.mjs','tests/stability.test.mjs']],
 ['teaching-stages',['scripts/verify-stages.mjs']],
 ['agent-repeat-and-controls',['scripts/verify-day3-agent.mjs']],
]
for(const [name,args] of steps){
 console.log(`\n=== Day 3: ${name} ===`)
 const result=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:180000})
 const output=(result.stdout??'')+(result.stderr??'')
 writeFileSync(path.join(directory,name+'.log'),output)
 process.stdout.write(output)
 if(result.error||result.status!==0){console.error(result.error?.message??`Failed: ${name}`);process.exit(result.status??1)}
}
console.log('\nDAY 3 PASS: 24 tests, five teaching stages, two Agent rounds, host cancellation, unload and recovery.')
console.log('Evidence uses an offline scripted model. Desktop-client integration and live-model reasoning remain separate.')
