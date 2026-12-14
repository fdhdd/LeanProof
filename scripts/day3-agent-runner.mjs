import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, readFile, writeFile, copyFile, access } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { OfflineDemoAdapter } from './day2-runner.mjs'
import * as LeanProof from '../dist/plugin.js'

export const name = 'leanproof-day3-agent-verification'
export const inject = ['agentLoop', 'agents', 'tools', 'llm']
const root = fileURLToPath(new URL('../', import.meta.url))

async function waitForFile(file) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    try { await access(file); return }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    await new Promise(resolve => setTimeout(resolve, 30))
  }
  throw new Error('Lean wait marker was not created: ' + file)
}

export async function apply(ctx) {
  const reportDir = path.join(root, 'reports', 'day3')
  await mkdir(reportDir, { recursive: true })
  const events = []
  const outcomes = []
  const handles = []
  ctx.on('session/event', (session, event) => { events.push({ sessionId: session.id, event }) })
  ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'lean_check') outcomes.push({ callId: exec.callId, agentId: exec.agent?.id, arguments: exec.arguments, result })
  })
  ctx.llm.registerAdapter(['leanproof-offline-demo'], new OfflineDemoAdapter())
  let plugin = ctx.plugin(LeanProof, { projectDir: path.join(root, 'demo'), timeoutMs: 30000 })
  await plugin.await()
  const create = async () => {
    const handle = await ctx.agents.create({ sessionId: 'leanproof-day3-' + randomUUID(), meta: { cwd: root },
      agentOptions: { provider: 'leanproof-offline-demo', model: 'scripted-tool-calls' } })
    handles.push(handle)
    return handle.agent
  }
  const begin = (agent, args) => {
    const offset = outcomes.length
    agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: JSON.stringify(args) }] })
    return async () => {
      await agent.whenIdle()
      assert.equal(outcomes.length, offset + 1)
      assert.equal(outcomes.at(-1).agentId, agent.id)
      return outcomes.at(-1)
    }
  }
  const scenario = async (label) => {
    const directory = path.join(reportDir, label + '-' + randomUUID().slice(0, 8))
    await mkdir(directory, { recursive: true })
    for (const file of ['lean-toolchain','lakefile.toml']) await copyFile(path.join(root, 'demo', file), path.join(directory, file))
    return directory
  }
  try {
    const failed = await readFile(path.join(root, 'demo/Failure.lean'), 'utf8')
    const fixed = await readFile(path.join(root, 'demo/Success.lean'), 'utf8')
    assert.equal(failed.split('\n')[0], fixed.split('\n')[0])
    const rounds = []
    for (let round = 1; round <= 2; round++) {
      const agent = await create()
      const directory = await scenario('round' + round)
      await writeFile(path.join(directory, 'Demo.lean'), failed)
      const one = []
      for (const [label, args, expected] of [
        ['success', { filePath:'Success.lean' }, 'success'],
        ['failure', { filePath:'Failure.lean' }, 'compilation_failed'],
        ['before-fix', { projectDir:directory, filePath:'Demo.lean' }, 'compilation_failed'],
      ]) {
        const record = await begin(agent, args)()
        assert.equal(record.result.value.status, expected)
        one.push({label,...record})
        console.log(`[Day3 round ${round}] ${label}: ${record.result.value.status}`)
        if (label === 'failure') console.log('  diagnostic: ' + JSON.stringify(record.result.value.diagnostics[0]))
      }
      await writeFile(path.join(directory,'Demo.lean'), fixed)
      const record = await begin(agent, {projectDir:directory,filePath:'Demo.lean'})()
      assert.equal(record.result.value.status, 'success')
      one.push({label:'after-fix',...record})
      console.log(`[Day3 round ${round}] explicit proof edit: exact True.intro -> rfl`)
      console.log(`[Day3 round ${round}] after-fix: success (same theorem)`)
      rounds.push({round,initialProof:failed,correctedProof:fixed,outcomes:one})
    }
    const controls = []
    for (const action of ['agent-cancel','plugin-unload']) {
      const agent = await create()
      const directory = await scenario(action)
      const marker = 'started-' + randomUUID() + '.txt'
      await writeFile(path.join(directory,'Wait.lean'), `#eval IO.FS.writeFile ${JSON.stringify(marker)} "started"\n#eval IO.sleep 30000\n`)
      const finish = begin(agent, {projectDir:directory,filePath:'Wait.lean',timeoutMs:60000})
      await waitForFile(path.join(directory,marker))
      if (action === 'agent-cancel') agent.cancel({kind:'user'})
      else await plugin.dispose()
      const record = await finish()
      assert.equal(record.result.isError, true)
      assert.equal(record.result.error.info.code, action === 'agent-cancel' ? 'ABORTED' : 'LEANPROOF_UNLOADED')
      if (action === 'plugin-unload') {
        assert.equal(ctx.tools.get('lean_check'), undefined)
        plugin = ctx.plugin(LeanProof,{projectDir:path.join(root,'demo'),timeoutMs:30000})
        await plugin.await()
        assert.equal(ctx.tools.definitions().filter(x=>x.name==='lean_check').length,1)
      }
      const recovery = await begin(agent, {filePath:'Success.lean'})()
      assert.equal(recovery.result.value.status,'success')
      controls.push({action,waitMarkerObserved:true,outcome:record,recovery})
      console.log(`[Day3 host] ${action}: ${record.result.error.info.code} after Lean started; recovery: success`)
    }
    await plugin.dispose()
    assert.equal(ctx.tools.get('lean_check'),undefined)
    const summary={mode:'offline-scripted-provider-real-dsh-agent',autonomousRepair:false,
      rounds,controls,lifecycle:{removedAfterUnload:true},verifiedAt:new Date().toISOString()}
    await writeFile(path.join(reportDir,'repeat-and-host-controls.json'),JSON.stringify(summary,null,2))
    await writeFile(path.join(reportDir,'session-events.json'),JSON.stringify(events,null,2))
    console.log('DAY 3 AGENT PASS: two independent rounds, host Agent cancellation, unload during Lean execution, and recovery.')
  } finally {
    await Promise.allSettled(handles.map(handle=>handle.dispose()))
    await plugin.dispose()
  }
}
