import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

export const root = fileURLToPath(new URL('./', import.meta.url))

/** Launches only official dsh profiles, isolated from the user's daily DSH_HOME. */
export async function runProfile(profileName, entries, extraArgs = []) {
  const home = path.join(root, '.dsh-local')
  const profile = path.join(home, 'profiles', profileName)
  await mkdir(profile, { recursive: true })
  await writeFile(path.join(profile, 'package.json'), JSON.stringify({
    name: 'dsh-profile-' + profileName, private: true, type: 'module', dependencies: {},
    dsh: { profile: { bundles: [] } },
  }, null, 2) + '\n')
  const rows = entries.map(entry => {
    const module = entry.name.startsWith('./') ? pathToFileURL(path.resolve(root, entry.name)).href : entry.name
    let text = `    - id: ${entry.id}\n      name: ${JSON.stringify(module)}\n`
    if (entry.config) text += '      config: ' + JSON.stringify(entry.config) + '\n'
    return text
  }).join('')
  await writeFile(path.join(profile, 'cordis.patch.yml'), '- insert:\n' + rows)
  return spawnSync(process.execPath, [path.join(root, '../node_modules/@deepseek-ai/dsh/lib/bin.js'), '--profile', profileName, ...extraArgs], {
    cwd: root, env: { ...process.env, DSH_HOME: home }, encoding: 'utf8', windowsHide: true, timeout: 120000,
  })
}

export const toolEntries = [
  { id: 'system-prompt', name: '@deepseek-ai/dsh-system-prompt' },
  { id: 'tools', name: '@deepseek-ai/dsh-tools' },
  { id: 'native-executor', name: '@deepseek-ai/dsh-tool-executor-native' },
]

export const agentEntries = [
  ...toolEntries,
  { id: 'sessions', name: '@deepseek-ai/dsh-session' },
  { id: 'session-projections', name: '@deepseek-ai/dsh-session-projection' },
  { id: 'agents', name: '@deepseek-ai/dsh-agent' },
  { id: 'llm', name: '@deepseek-ai/dsh-llm' },
  { id: 'agent-loop', name: '@deepseek-ai/dsh-agent-loop' },
]

