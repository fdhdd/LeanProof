import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'

const here = path.dirname(fileURLToPath(import.meta.url))
const adjacent = path.resolve(here, '..')
const project = process.env.LEANPROOF_PROJECT
  ? path.resolve(process.env.LEANPROOF_PROJECT)
  : adjacent
const options = { home: path.join(project, '.dsh-web-leanproof'), port: 3081, open: true, dump: false, build: true }
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i]
  if (arg === '--no-open') options.open = false
  else if (arg === '--dump-config') options.dump = true
  else if (arg === '--skip-build') options.build = false
  else if (arg === '--home' && process.argv[i + 1]) options.home = path.resolve(process.argv[++i])
  else if (arg === '--port' && process.argv[i + 1]) options.port = Number(process.argv[++i])
  else throw new Error('Unknown or incomplete option: ' + arg)
}
if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) throw new Error('Invalid port.')

const dshRoot = path.join(project, 'node_modules', '@deepseek-ai', 'dsh')
const manifest = JSON.parse(readFileSync(path.join(dshRoot, 'package.json'), 'utf8'))
if (manifest.version !== '0.2.2-rc.5') throw new Error('This launcher is verified for DSH 0.2.2-rc.5; review the preset before upgrading.')

if (options.build) {
  console.log('[LeanProof Web] Building plugin...')
  const build = spawnSync(process.execPath, [path.join(project, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', path.join(project, 'tsconfig.json')], {
    cwd: project, stdio: 'inherit', windowsHide: true,
  })
  if (build.error) throw build.error
  if (build.status !== 0) process.exit(build.status ?? 1)
}
if (!existsSync(path.join(project, 'dist', 'plugin.js'))) throw new Error('dist/plugin.js is missing; run npm.cmd run build.')

const standardFile = path.join(project, 'node_modules', '@deepseek-ai', 'dsh-web-app', 'presets', 'standard.patch.yml')
const standard = readFileSync(standardFile, 'utf8').replace(/\r\n/g, '\n')
if (!standard.includes('    - id: preset-standard\n') || !standard.includes('        id: standard\n')) {
  throw new Error('The shipped standard preset format changed; review this launcher.')
}
let patch = standard.slice(standard.indexOf('- insert:'))
  .replace('    - id: preset-standard\n', '    - id: preset-leanproof\n')
  .replace('        id: standard\n', '        id: leanproof\n        name: "LeanProof 演示"\n        description: "标准模式加 Lean4 文件检查工具 lean_check"\n')
const elanLake = path.join(process.env.USERPROFILE ?? '', '.elan', 'bin', 'lake.exe')
const savedConfig = JSON.parse(readFileSync(path.join(project, 'config', 'leanproof.json'), 'utf8'))
const configuredProject = path.resolve(project, savedConfig.projectDir ?? './demo')
const lake = (savedConfig.lakeExecutable ?? 'lake') === 'lake' && existsSync(elanLake)
  ? elanLake : (savedConfig.lakeExecutable ?? 'lake')
patch = '# Generated from DSH 0.2.2-rc.5 standard preset; adds one agent-local tool plugin.\n' + patch.trimEnd() + '\n' +
  '          - id: leanproof\n' +
  '            name: ' + JSON.stringify(pathToFileURL(path.join(project, 'dist', 'plugin.js')).href) + '\n' +
  '            config:\n' +
  '              projectDir: ' + JSON.stringify(configuredProject) + '\n' +
  '              timeoutMs: ' + JSON.stringify(savedConfig.timeoutMs ?? 10000) + '\n' +
  '              lakeExecutable: ' + JSON.stringify(lake) + '\n' +
  '              maxOutputBytes: ' + JSON.stringify(savedConfig.maxOutputBytes ?? 1048576) + '\n'

mkdirSync(options.home, { recursive: true })
const patchFile = path.join(options.home, 'leanproof-web.patch.yml')
writeFileSync(patchFile, patch, 'utf8')
console.log('[LeanProof Web] Preset: LeanProof 演示 (leanproof)')
console.log('[LeanProof Web] Home: ' + options.home)
console.log('[LeanProof Web] New conversation: select this preset before sending a message.')

const args = [path.join(dshRoot, 'lib', 'bin.js'), '--profile', 'web', '--patch', patchFile]
if (options.dump) args.push('--dump-config')
else {
  if (!options.open) args.push('--no-open')
  args.push('--port', String(options.port))
}
const child = spawn(process.execPath, args, {
  cwd: project, env: { ...process.env, DSH_HOME: options.home }, stdio: 'inherit', windowsHide: true,
})
child.once('error', error => { console.error(error.message); process.exitCode = 1 })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { child.kill(signal) })
child.once('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1)
})
