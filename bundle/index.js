import { mkdirSync, copyFileSync, constants, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import * as plugin from './lib/plugin.js'

export const name = 'leanproof'
export const inject = plugin.inject
export function apply(ctx) {
  const home = process.env.DSH_HOME || path.join(homedir(), '.dsh')
  const projectDir = path.resolve(home, 'leanproof', 'demo-v1')
  mkdirSync(projectDir, { recursive: true })
  for (const file of ['lakefile.toml','lean-toolchain','Valid.lean','Failure.lean','Success.lean','Showcase.lean','Placeholder.lean','Goal.lean']) {
    const target = path.join(projectDir, file)
    try {
      copyFileSync(new URL('./demo/' + file, import.meta.url), target, constants.COPYFILE_EXCL)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  const lake = path.join(homedir(), '.elan', 'bin', process.platform === 'win32' ? 'lake.exe' : 'lake')
  return plugin.apply(ctx, {projectDir, timeoutMs:30000, maxOutputBytes:1048576, lakeExecutable:existsSync(lake) ? lake : 'lake'})
}
