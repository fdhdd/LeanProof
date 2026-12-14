import { realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { checkFile, type CheckResult } from './checker.js'
import { resultSchema, renderResult } from './tool-output.js'

import { registerExtras } from './extras.js'
export const name = 'leanproof'
export const inject = ['tools']

/** An accepted invocation whose owning plugin has been unloaded. */
export class LeanProofUnloadedError extends HarnessError {
  constructor() { super('LeanProof plugin was unloaded; reload the plugin before checking again.', 'LEANPROOF_UNLOADED') }
}

export interface Config {
  projectDir: string
  timeoutMs: number
  lakeExecutable: string
  maxOutputBytes: number
}

/** Validated deployment defaults; a call can override the project and timeout. */
export const Config: Schema<Config> = Schema.object({
  projectDir: Schema.string().min(1).default('./demo'),
  timeoutMs: Schema.number().step(1).min(1).max(60000).default(10000),
  lakeExecutable: Schema.string().min(1).default('lake'),
  maxOutputBytes: Schema.number().step(1).min(1).default(1048576),
})

/** Registers lean_check and waits for owned checks to settle during unload. */
export function apply(ctx: Context, config: Config): void {
  const projectDir = realpathSync(path.resolve(config.projectDir))
  if (!statSync(projectDir).isDirectory()) throw new Error('LeanProof projectDir is not a directory.')
  let accepting = true
  const active = new Map<AbortController, Promise<unknown>>()
  ctx.effect(() => {
    console.log('[LeanProof] initialized ' + JSON.stringify({ projectDir, timeoutMs: config.timeoutMs, stage: 'showcase-0.4.0' }))
    return async () => {
      accepting = false
      for (const controller of active.keys()) controller.abort(new LeanProofUnloadedError())
      await Promise.allSettled(active.values())
      console.log('[LeanProof] disposed')
    }
  })
  registerExtras(ctx, {...config, projectDir}, active, () => accepting)
  ctx.tools.register(defineTool({
    name: 'lean_check',
    description: 'Check a Lean4 file in a prepared local project. Returns success, compilation diagnostics, or execution failure. Does not edit files. After a correction, call again to verify it.',
    parameters: {
      filePath: { type: 'string', required: true, description: 'Existing .lean file relative to projectDir.' },
      projectDir: { type: 'string', description: 'Only the configured project can be used.' },
      timeoutMs: { type: 'integer', description: 'Optional timeout in ms, 1–60000; defaults to plugin configuration.' },
    },
    output: { schema: resultSchema, render: (_args, value) => [{ type: 'text', text: renderResult(value) }] },
    async execute(args, exec) {
      if (!args.filePath.trim()) throw new ToolArgsError(['filePath must not be blank.'])
      if (args.projectDir !== undefined && path.resolve(args.projectDir) !== projectDir) throw new ToolArgsError(['This preset only allows its configured project.'])
      if (args.timeoutMs !== undefined && (args.timeoutMs < 1 || args.timeoutMs > 60000)) throw new ToolArgsError(['timeoutMs must be between 1 and 60000.'])
      exec.signal.throwIfAborted()
      if (!accepting) throw new LeanProofUnloadedError()
      const controller = new AbortController()
      const forward = () => controller.abort(exec.signal.reason)
      exec.signal.addEventListener('abort', forward, { once: true })
      if (exec.signal.aborted) forward()
      const pending = checkFile({
        projectDir: projectDir, filePath: args.filePath, timeoutMs: args.timeoutMs ?? config.timeoutMs,
      }, { signal: controller.signal, executable: config.lakeExecutable, maxOutputBytes: config.maxOutputBytes })
      active.set(controller, pending)
      try {
        const result = await pending
        controller.signal.throwIfAborted()
        return result
      } finally {
        exec.signal.removeEventListener('abort', forward)
        active.delete(controller)
      }
    },
  }))
}
