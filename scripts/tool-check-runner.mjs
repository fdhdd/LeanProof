import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import * as LeanProof from '../dist/plugin.js'

export const name = 'leanproof-manual-tool-runner'
export const inject = ['tools']
export async function apply(ctx, config) {
  const fiber = ctx.plugin(LeanProof, config.plugin)
  await fiber.await()
  try {
    const batch = await ctx.tools.execute({
      signal: new AbortController().signal,
      calls: [{ type: 'tool-call', id: randomUUID(), name: 'lean_check', arguments: JSON.stringify(config.request) }],
    })
    const record = { verifiedAt: new Date().toISOString(), mode: 'real-dsh-tool-pipeline-agentless', arguments: config.request, result: batch.results[0].result }
    const directory = new URL('../reports/day2/', import.meta.url)
    await mkdir(directory, { recursive: true })
    await writeFile(new URL('manual-tool-result.json', directory), JSON.stringify(record, null, 2))
    console.log(JSON.stringify(record, null, 2))
    console.log('[LeanProof tool] completed')
  } finally { await fiber.dispose() }
}
