import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { root,runProfile,agentEntries } from './profile.mjs'

const directory=path.join(root,'reports/day3')
await mkdir(directory,{recursive:true})
const result=await runProfile('leanproof-day3-agent', [...agentEntries,
  {id:'day3-agent-verification',name:'./scripts/day3-agent-runner.mjs'}])
const output=(result.stdout??'')+(result.stderr??'')
await writeFile(path.join(directory,'agent-profile.log'),output)
process.stdout.write(output)
if(result.error)throw result.error
assert.equal(result.status,0)
assert.ok(output.includes('DAY 3 AGENT PASS'))
