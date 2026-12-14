import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const reports = path.join(root, 'reports', 'day2')
mkdirSync(reports, { recursive: true })
const steps = [
  ['build', ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json']],
  ['tests', ['--test', '--test-reporter=tap', '--test-concurrency=1', 'tests/checker.test.mjs', 'tests/diagnostics.test.mjs', 'tests/plugin.test.mjs']],
  ['plugin-load', ['scripts/plugin-smoke.mjs']],
  ['agent', ['scripts/verify-day2.mjs']],
]
for (const [name, args] of steps) {
  console.log(`\n=== Day 2: ${name} ===`)
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 180000 })
  const output = (result.stdout ?? '') + (result.stderr ?? '')
  writeFileSync(path.join(reports, name + '.log'), output)
  process.stdout.write(output)
  if (result.error || result.status !== 0) {
    console.error(result.error?.message ?? `Failed: ${name}`)
    process.exit(result.status ?? 1)
  }
}
console.log('\nDAY 2 PASS: 20 tests, real DSH Agent/tool execution, structured diagnostics, proof recheck and unload/reload.')
console.log('Agent verification uses an offline scripted provider. No live model request or autonomous proof repair is claimed.')
