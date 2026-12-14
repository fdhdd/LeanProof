import path from 'node:path'
import { checkFile } from './checker.js'

const args = process.argv.slice(2)
if (args.includes('--help') || args.length === 0) {
  console.log('Usage: npm run check -- --file Success.lean [--project ./demo] [--timeout 10000] [--lake <lake.exe>]')
  console.log('Exit codes: 0 passed; 1 Lean compilation failed; 2 execution error; 3 timeout; 130 cancelled.')
  process.exit(args.length === 0 ? 2 : 0)
}
const values = new Map<string, string>()
for (let index = 0; index < args.length; index += 2) {
  const key = args[index]
  const value = args[index + 1]
  if (!['--file', '--project', '--timeout', '--lake'].includes(key) || value === undefined || values.has(key)) {
    console.error(`Unknown, duplicate or incomplete option: ${key}`)
    process.exit(2)
  }
  values.set(key, value)
}
const filePath = values.get('--file')
if (!filePath) { console.error('--file is required.'); process.exit(2) }
const controller = new AbortController()
const cancel = () => controller.abort()
process.once('SIGINT', cancel)
process.once('SIGTERM', cancel)
try {
  const result = await checkFile({
    projectDir: path.resolve(values.get('--project') ?? './demo'), filePath,
    timeoutMs: values.has('--timeout') ? Number(values.get('--timeout')) : undefined,
  }, { signal: controller.signal, executable: values.get('--lake') })
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = { success: 0, compilation_failed: 1, execution_error: 2, timeout: 3, cancelled: 130 }[result.status]
} finally {
  process.removeListener('SIGINT', cancel)
  process.removeListener('SIGTERM', cancel)
}
