import { statSync } from 'node:fs'
import path from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'

export const name = 'leanproof-day1'

export interface Config { projectDir: string; timeoutMs: number }

/** Plugin defaults, separate from the future tool's per-call input. */
export const Config: Schema<Config> = Schema.object({
  projectDir: Schema.string().default('./demo'),
  timeoutMs: Schema.number().min(1).max(60000).default(10000),
})

/** Day 1 entry validates its environment and demonstrates mount/disposal; tools are added on Day 2. */
export function apply(ctx: Context, config: Config): void {
  const projectDir = path.resolve(config.projectDir)
  if (!statSync(projectDir).isDirectory()) throw new Error('LeanProof projectDir is not a directory.')
  ctx.effect(() => {
    console.log('[LeanProof] initialized ' + JSON.stringify({ projectDir, timeoutMs: config.timeoutMs, stage: 'day1' }))
    return () => { console.log('[LeanProof] disposed') }
  })
}
