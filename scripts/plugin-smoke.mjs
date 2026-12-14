import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const home = path.join(root, '.dsh-local')
const profileDir = path.join(home, 'profiles', 'leanproof-day1')
await mkdir(profileDir, { recursive: true })
await writeFile(path.join(profileDir, 'package.json'), JSON.stringify({
  name: 'dsh-profile-leanproof-day1', private: true, type: 'module', dependencies: {},
  dsh: { profile: { bundles: [] } },
}, null, 2) + '\n')
const patch = '- insert:\n' +
  '    - id: leanproof-day1\n' +
  '      name: ' + JSON.stringify(pathToFileURL(path.join(root, 'dist/plugin.js')).href) + '\n' +
  '      config:\n' +
  '        projectDir: ' + JSON.stringify(path.join(root, 'demo')) + '\n' +
  '        timeoutMs: 10000\n'
await writeFile(path.join(profileDir, 'cordis.patch.yml'), patch)
const args = ['--profile', 'leanproof-day1', ...process.argv.slice(2)]
const result = spawnSync(process.execPath, [path.join(root, 'node_modules/@deepseek-ai/dsh/lib/bin.js'), ...args], {
  cwd: root, env: { ...process.env, DSH_HOME: home }, encoding: 'utf8', windowsHide: true, timeout: 20000,
})
process.stdout.write(result.stdout ?? '')
process.stderr.write(result.stderr ?? '')
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)
if (!args.includes('--dump-config') && !result.stdout.includes('[LeanProof] initialized')) {
  throw new Error('DSH exited without the plugin initialization evidence.')
}
