import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { runProfile, toolEntries, root } from './profile.mjs'

const values = new Map()
const args = process.argv.slice(2)
for (let index = 0; index < args.length; index += 2) {
  const key = args[index]
  if (!['--file','--project','--timeout'].includes(key) || args[index + 1] === undefined || values.has(key)) {
    throw new Error('Usage: npm run tool:check -- --file Failure.lean [--timeout 30000] [--project <directory>]')
  }
  values.set(key, args[index + 1])
}
if (!values.has('--file')) throw new Error('--file is required.')
const plugin = JSON.parse(await readFile(path.join(root, 'config/leanproof.json'), 'utf8'))
plugin.projectDir = path.resolve(root, plugin.projectDir)
const request = { filePath: values.get('--file') }
if (values.has('--project')) request.projectDir = path.resolve(values.get('--project'))
if (values.has('--timeout')) request.timeoutMs = Number(values.get('--timeout'))
const result = await runProfile('leanproof-manual-tool', [
  ...toolEntries, { id: 'manual-tool-runner', name: './scripts/tool-check-runner.mjs', config: { plugin, request } },
])
process.stdout.write(result.stdout ?? '')
process.stderr.write(result.stderr ?? '')
if (result.error) throw result.error
if (result.status !== 0 || !result.stdout.includes('[LeanProof tool] completed')) process.exit(result.status || 2)
const output = JSON.parse(await readFile(path.join(root, 'reports/day2/manual-tool-result.json'), 'utf8'))
process.exitCode = output.result.isError ? 2 : { success:0, compilation_failed:1, execution_error:2, timeout:3, cancelled:130 }[output.result.value.status]
