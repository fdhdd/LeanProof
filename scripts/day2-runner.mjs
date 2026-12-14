import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import * as LeanProof from '../dist/plugin.js'

export const name = 'leanproof-day2-verification'
export const inject = ['agentLoop', 'agents', 'tools', 'llm']
const root = fileURLToPath(new URL('../', import.meta.url))

/** Deterministic test provider. The Agent loop, tool pipeline and Lean execution remain real. */
export class OfflineDemoAdapter extends LlmAdapter {
  async *stream(options) {
    options.signal?.throwIfAborted()
    const last = options.messages.at(-1)
    let block
    let reason
    if (last?.role === 'tool') {
      block = { type: 'text', text: '离线脚本化模型收到实际工具结果：\n' + last.content.filter(x => x.type === 'text').map(x => x.text).join('\n') }
      reason = { kind: 'stop' }
    } else {
      const prompt = [...options.messages].reverse().find(x => x.role === 'user')
      const text = prompt.content.filter(x => x.type === 'text').map(x => x.text).join('')
      assert.ok(options.tools?.some(x => x.name === 'lean_check'), 'Agent request must include the registered tool schema.')
      block = { type: 'tool-call', id: randomUUID(), name: 'lean_check', arguments: text }
      reason = { kind: 'tool-calls' }
    }
    yield { type: 'block-start', index: 0, blockType: block.type }
    yield { type: 'block-end', index: 0, block }
    yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0 } }
    yield { type: 'finish', reason }
  }
}

export async function apply(ctx) {
  const reportDir = path.join(root, 'reports', 'day2')
  await mkdir(reportDir, { recursive: true })
  const events = []
  const outcomes = []
  ctx.on('session/event', (session, event) => { events.push({ sessionId: session.id, event }) })
  ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'lean_check') outcomes.push({ callId: exec.callId, agentId: exec.agent?.id, arguments: exec.arguments, result })
  })
  ctx.llm.registerAdapter(['leanproof-offline-demo'], new OfflineDemoAdapter())
  const fiber = ctx.plugin(LeanProof, { projectDir: path.join(root, 'demo'), timeoutMs: 30000 })
  await fiber.await()
  assert.ok(ctx.tools.get('lean_check'))
  const handle = await ctx.agents.create({
    sessionId: 'leanproof-demo-' + randomUUID(), meta: { cwd: root },
    agentOptions: { provider: 'leanproof-offline-demo', model: 'scripted-tool-calls' },
  })
  const run = async (label, args) => {
    const offset = outcomes.length
    handle.agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: JSON.stringify(args) }] })
    await handle.agent.whenIdle()
    assert.equal(outcomes.length, offset + 1, `Agent case ${label} must execute one tool call.`)
    const result = outcomes.at(-1)
    assert.equal(result.agentId, handle.agent.id)
    console.log(`[Day2 Agent] ${label}: ${result.result.isError ? 'tool_error' : result.result.value.status}`)
    return result
  }
  try {
    assert.equal((await run('success', { filePath: 'Success.lean' })).result.value.status, 'success')
    const failure = await run('failure', { filePath: 'Failure.lean' })
    assert.equal(failure.result.value.status, 'compilation_failed')
    assert.ok(failure.result.value.diagnostics.some(x => x.line === 2 && x.severity === 'error'))
    const scenario = path.join(reportDir, 'scenario')
    await mkdir(scenario, { recursive: true })
    for (const file of ['lean-toolchain', 'lakefile.toml']) await copyFile(path.join(root, 'demo', file), path.join(scenario, file))
    const original = await readFile(path.join(root, 'demo', 'Failure.lean'), 'utf8')
    const fixed = await readFile(path.join(root, 'demo', 'Success.lean'), 'utf8')
    assert.equal(original.split('\n')[0], fixed.split('\n')[0], 'The theorem must not change.')
    await writeFile(path.join(scenario, 'Demo.lean'), original)
    assert.equal((await run('before-fix', { projectDir: scenario, filePath: 'Demo.lean' })).result.value.status, 'compilation_failed')
    // The demo script performs this edit explicitly; no autonomous model repair is claimed.
    await writeFile(path.join(scenario, 'Demo.lean'), fixed)
    await writeFile(path.join(reportDir, 'proof-diff.txt'), '-  exact True.intro\n+  rfl\n')
    assert.equal((await run('after-fix', { projectDir: scenario, filePath: 'Demo.lean' })).result.value.status, 'success')
    assert.equal((await run('missing-file', { filePath: 'Missing.lean' })).result.value.status, 'execution_error')
    assert.equal((await run('invalid-argument', { filePath: 123 })).result.isError, true)
    await fiber.dispose()
    assert.equal(ctx.tools.get('lean_check'), undefined, 'Unload must revoke registration.')
    const again = ctx.plugin(LeanProof, { projectDir: path.join(root, 'demo'), timeoutMs: 30000 })
    await again.await()
    assert.equal(ctx.tools.definitions().filter(x => x.name === 'lean_check').length, 1)
    await again.dispose()
    const summary = { mode: 'offline-scripted-provider-real-dsh-agent', autonomousRepair: false, outcomes,
      lifecycle: { removedAfterUnload: true, exactlyOneAfterReload: true }, verifiedAt: new Date().toISOString() }
    await writeFile(path.join(reportDir, 'agent-results.json'), JSON.stringify(summary, null, 2))
    await writeFile(path.join(reportDir, 'session-events.json'), JSON.stringify(events, null, 2))
    console.log('DAY 2 AGENT PASS: real Agent loop and tool pipeline, real Lean checks, structured diagnostics, explicit proof repair and lifecycle verified.')
  } finally {
    await handle.dispose()
    await fiber.dispose()
  }
}
