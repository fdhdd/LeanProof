import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { runProfile, agentEntries, root } from './profile.mjs'

const reportDir = path.join(root, 'reports', 'day2')
await mkdir(reportDir, { recursive: true })
const result = await runProfile('leanproof-day2-agent', [
  ...agentEntries, { id: 'day2-verification', name: './scripts/day2-runner.mjs' },
])
const output = (result.stdout ?? '') + (result.stderr ?? '')
await writeFile(path.join(reportDir, 'agent-profile.log'), output)
process.stdout.write(output)
if (result.error) throw result.error
assert.equal(result.status, 0)
assert.ok(output.includes('DAY 2 AGENT PASS'), 'Missing Agent verification completion marker.')
