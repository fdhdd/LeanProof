import assert from 'node:assert/strict'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { checkFile } from '../dist/checker.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const reports = path.join(root, 'reports')
await mkdir(reports, { recursive: true })
const plugin = spawnSync(process.execPath, ['scripts/plugin-smoke.mjs'], { cwd: root, encoding: 'utf8', windowsHide: true })
await writeFile(path.join(reports, 'plugin-load.log'), (plugin.stdout ?? '') + (plugin.stderr ?? ''))
assert.equal(plugin.status, 0, plugin.stdout + plugin.stderr)
const result = { verifiedAt: new Date().toISOString(), projectDir: path.join(root, 'demo'), cases: {} }
for (const filePath of ['Success.lean', 'Failure.lean', 'Missing.lean']) {
  result.cases[filePath] = await checkFile({ projectDir: result.projectDir, filePath, timeoutMs: 30000 })
}
assert.equal(result.cases['Success.lean'].status, 'success')
assert.equal(result.cases['Failure.lean'].status, 'compilation_failed')
assert.equal(result.cases['Missing.lean'].status, 'execution_error')
const environment = {}
for (const [name, command, args] of [['node', process.execPath, ['--version']], ['lean', 'lean', ['--version']], ['lake', 'lake', ['--version']]]) {
  const version = spawnSync(command, args, { cwd: result.projectDir, encoding: 'utf8', windowsHide: true })
  assert.equal(version.status, 0, `${name}: ${version.stderr}`)
  environment[name] = version.stdout.trim()
}
for (const name of ['@deepseek-ai/dsh', '@deepseek-ai/cordis', 'typescript']) {
  environment[name] = JSON.parse(await readFile(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version
}
await writeFile(path.join(reports, 'environment.json'), JSON.stringify(environment, null, 2) + '\n')
await writeFile(path.join(reports, 'verification.json'), JSON.stringify(result, null, 2) + '\n')
console.log('PASS: real DSH profile initialized LeanProof; real Lean accepted Success.lean and rejected Failure.lean; missing input was handled.')
console.log('Evidence: reports/plugin-load.log, reports/verification.json, reports/environment.json')
