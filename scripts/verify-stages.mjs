import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {root,runProfile,toolEntries} from './profile.mjs'

const directory=path.join(root,'reports/day3')
await mkdir(directory,{recursive:true})
const build=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','-p','stages/tutorial/tsconfig.json'],{cwd:root,encoding:'utf8',windowsHide:true})
assert.equal(build.status,0,build.stdout+build.stderr)
const base='./reports/day3/stage-build/stages/tutorial/'
const evidence=[]
async function profile(stage,entries,marker){
  const result=await runProfile('leanproof-teaching-'+stage,entries)
  assert.equal(result.status,0,result.stderr)
  assert.ok(result.stdout.includes(marker),result.stdout+result.stderr)
  evidence.push({stage,method:'official-dsh-profile',stdout:result.stdout,stderr:result.stderr})
  console.log(`Stage ${stage}: verified`)
}
await profile('01',[{id:'entry',name:base+'01-entry/plugin.js'}],'[Stage01] initialized')
const checker=await import(pathToFileURL(path.join(root,base,'02-checker/checker.js')))
const results=[]
for(const filePath of ['Success.lean','Failure.lean'])results.push(await checker.checkFile({projectDir:path.join(root,'demo'),filePath,timeoutMs:30000}))
assert.deepEqual(results.map(x=>x.status),['success','compilation_failed'])
evidence.push({stage:'02',method:'real-Lean-independent-function',results})
console.log('Stage 02: verified')
await profile('03',[{id:'config',name:base+'03-config/plugin.js',config:{projectDir:path.join(root,'demo'),timeoutMs:12345}}],'"timeoutMs":12345')
const {createTool}=await import(pathToFileURL(path.join(root,base,'04-tool-definition/tool.js')))
const tool=createTool(path.join(root,'demo'))
assert.equal(tool.name,'lean_check')
const result=await tool.execute({filePath:'Success.lean'},{signal:new AbortController().signal})
assert.equal(result.status,'success')
evidence.push({stage:'04',method:'constructed-definition-function-test-not-registered',parameters:tool.parameters,outputSchema:tool.output.schema,result})
console.log('Stage 04: verified')
await profile('05',[...toolEntries,
 {id:'registration',name:base+'05-registration/plugin.js',config:{projectDir:path.join(root,'demo'),timeoutMs:30000}},
 {id:'proof',name:'./scripts/stage-registration-proof.mjs'},
],'[Stage05] lean_check registered exactly once')
await writeFile(path.join(directory,'stage-evidence.json'),JSON.stringify({verifiedAt:new Date().toISOString(),evidence},null,2))
console.log('FIVE TEACHING STAGES PASS')
