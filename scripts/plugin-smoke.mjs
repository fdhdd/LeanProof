import path from 'node:path'
import { runProfile, toolEntries, root } from './profile.mjs'

const args = ['--profile', 'leanproof-day1', ...process.argv.slice(2)]
const result = await runProfile('leanproof-day1', [
  ...toolEntries, { id: 'leanproof', name: './dist/plugin.js', config: { projectDir: path.join(root, 'demo') } },
], process.argv.slice(2))
process.stdout.write(result.stdout ?? '')
process.stderr.write(result.stderr ?? '')
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)
if (!args.includes('--dump-config') && !result.stdout.includes('[LeanProof] initialized')) {
  throw new Error('DSH exited without the plugin initialization evidence.')
}
