import assert from 'node:assert/strict'
import { test } from 'node:test'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as NativeExecutor from '@deepseek-ai/dsh-tool-executor-native'
import * as LeanProof from '../dist/plugin.js'

const projectDir = path.resolve('demo')
async function setup(config = {}) {
  const ctx = new Context()
  const fibers = [ctx.plugin(SystemPrompt), ctx.plugin(Tools), ctx.plugin(NativeExecutor)]
  await Promise.all(fibers.map(f => f.await()))
  const fiber = ctx.plugin(LeanProof, { projectDir, timeoutMs: 30000, ...config })
  fibers.push(fiber)
  await fiber.await()
  const invoke = async (args, signal = new AbortController().signal) => {
    const batch = await ctx.tools.execute({ signal, calls: [{ type: 'tool-call', id: randomUUID(), name: 'lean_check', arguments: JSON.stringify(args) }] })
    return batch.results[0].result
  }
  return { ctx, fiber, invoke, close: async () => { for (const f of fibers.reverse()) await f.dispose() } }
}

test('config supplies defaults and validates values before use', () => {
  const config = LeanProof.Config({})
  assert.equal(config.projectDir, './demo')
  assert.equal(config.timeoutMs, 10000)
  assert.equal(config.lakeExecutable, 'lake')
  for (const timeoutMs of ['slow', 0, 60001, 1.5]) assert.throws(() => LeanProof.Config({ timeoutMs }))
})
test('registered tool executes through the real native pipeline and returns validated diagnostics', async () => {
  const world = await setup()
  try {
    assert.ok(world.ctx.tools.schemas().some(x => x.name === 'lean_check'))
    const result = await world.invoke({ filePath: 'Failure.lean' })
    assert.equal(result.isError, false)
    assert.equal(result.value.status, 'compilation_failed')
    assert.equal(result.value.diagnostics[0].line, 2)
    assert.match(result.content[0].text, /Failure.lean:2:2/)
  } finally { await world.close() }
})
test('plugin timeout applies by default and a per-call override takes precedence', async () => {
  const world = await setup({ timeoutMs: 1 })
  try {
    assert.equal((await world.invoke({ filePath: 'Success.lean' })).value.status, 'timeout')
    const result = await world.invoke({ filePath: 'Success.lean', timeoutMs: 30000 })
    assert.equal(result.value.status, 'success')
    assert.equal(result.value.command.cwd, projectDir)
  } finally { await world.close() }
})
test('tool arguments are rejected before execution', async () => {
  const world = await setup()
  try {
    for (const args of [{}, { filePath: 123 }, { filePath: ' ' }, { filePath: 'Success.lean', timeoutMs: 0 }]) {
      const result = await world.invoke(args)
      assert.equal(result.isError, true)
      assert.equal(result.value, undefined)
    }
  } finally { await world.close() }
})
test('caller cancellation is preserved as a framework tool error', async () => {
  const world = await setup()
  const controller = new AbortController()
  try {
    const pending = world.invoke({ filePath: 'Success.lean' }, controller.signal)
    const timer = setTimeout(() => controller.abort(new DOMException('manual cancellation', 'AbortError')), 50)
    const result = await pending
    clearTimeout(timer)
    assert.equal(result.isError, true)
    assert.equal(result.error.info.name, 'AbortError')
    assert.equal(result.error.info.code, 'ABORTED')
    assert.equal((await world.invoke({ filePath: 'Success.lean' })).value.status, 'success')
  } finally { await world.close() }
})
test('unloading revokes the tool, drains work and permits exactly one fresh registration', async () => {
  const world = await setup()
  try {
    const pending = world.invoke({ filePath: 'Success.lean' })
    await new Promise(resolve => setTimeout(resolve, 50))
    await world.fiber.dispose()
    const interrupted = await pending
    assert.equal(interrupted.isError, true)
    assert.equal(interrupted.error.info.code, 'LEANPROOF_UNLOADED')
    assert.equal(world.ctx.tools.get('lean_check'), undefined)
    const replacement = world.ctx.plugin(LeanProof, { projectDir, timeoutMs: 30000 })
    await replacement.await()
    assert.equal(world.ctx.tools.definitions().filter(t => t.name === 'lean_check').length, 1)
    await replacement.dispose()
  } finally { await world.close() }
})
