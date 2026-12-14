import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
mkdirSync(path.join(root, 'reports'), { recursive: true })
const steps = [
  ['build', ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json']],
  ['tests', ['--test', '--test-reporter=tap', 'tests/checker.test.mjs']],
  ['verification', ['scripts/verify.mjs']],
]
for (const [name, args] of steps) {
  console.log(`\n=== ${name} ===`)
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 120000 })
  const log = (result.stdout ?? '') + (result.stderr ?? '')
  writeFileSync(path.join(root, 'reports', name + '.log'), log)
  process.stdout.write(log)
  if (result.error || result.status !== 0) {
    console.error(result.error?.message ?? `Failed: ${name}`)
    process.exit(result.status ?? 1)
  }
}
console.log('\nDAY 1 PASS. Build, 9 tests, real DSH profile initialization and real Lean outcomes verified.')
console.log('This is Day 1 only: Agent tool registration and structured Lean diagnostics are Day 2 tasks.')
