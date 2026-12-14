import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { checkFile } from '../dist/checker.js'

const projectDir = path.resolve('demo')
const request = { projectDir, filePath: 'Success.lean', timeoutMs: 30000 }
const fixture = path.resolve('tests/fixtures/process.mjs')

async function removeOwned(directory) {
  assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir()) + path.sep))
  assert.ok(path.basename(directory).startsWith('LeanProof day3 '))
  await rm(directory, { recursive: true, force: true })
}

test('invalid and non-directory projects fail before command execution', async () => {
  for (const directory of [path.join(projectDir, 'missing-project-day3'), path.join(projectDir, 'Success.lean')]) {
    const result = await checkFile({ ...request, projectDir: directory })
    assert.equal(result.status, 'execution_error')
    assert.equal(result.command, null)
    assert.equal(result.exitCode, null)
  }
})

test('real Lean compiles a project and filename containing spaces', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'LeanProof day3 spaces '))
  try {
    const project = path.join(directory, 'project with spaces')
    await mkdir(project)
    for (const file of ['lean-toolchain', 'lakefile.toml']) await copyFile(path.join(projectDir, file), path.join(project, file))
    await copyFile(path.join(projectDir, 'Success.lean'), path.join(project, 'Proof with spaces.lean'))
    const result = await checkFile({ projectDir: project, filePath: 'Proof with spaces.lean', timeoutMs: 30000 })
    assert.equal(result.status, 'success', result.stdout + result.stderr)
    assert.equal(result.exitCode, 0)
    assert.equal(result.command.args.at(-1), 'Proof with spaces.lean')
  } finally { await removeOwned(directory) }
})

async function pidCase(kind) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'LeanProof day3 pid '))
  const pidFile = path.join(directory, 'child.pid')
  const previous = process.env.LEANPROOF_PID_FILE
  process.env.LEANPROOF_PID_FILE = pidFile
  const controller = new AbortController()
  let pending
  try {
    pending = checkFile({ ...request, timeoutMs: kind === 'timeout' ? 3000 : 30000 }, {
      executable: process.execPath, argumentPrefix: [fixture, 'wait'], signal: controller.signal,
    })
    let pid
    const deadline = Date.now() + 2500
    while (!pid && Date.now() < deadline) {
      try { pid = Number(await readFile(pidFile, 'utf8')) }
      catch (error) { if (error.code !== 'ENOENT') throw error }
      if (!pid) await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.ok(Number.isSafeInteger(pid) && pid > 0, 'The controlled child must have actually started.')
    process.kill(pid, 0)
    if (kind === 'cancelled') controller.abort()
    const result = await pending
    assert.equal(result.status, kind)
    assert.equal(result.cleanupError, null)
    assert.throws(() => process.kill(pid, 0), error => error.code === 'ESRCH')
    const next = await checkFile(request, { executable: process.execPath, argumentPrefix: [fixture, 'echo'] })
    assert.equal(next.status, 'success')
  } finally {
    controller.abort()
    if (pending) await pending
    if (previous === undefined) delete process.env.LEANPROOF_PID_FILE
    else process.env.LEANPROOF_PID_FILE = previous
    await removeOwned(directory)
  }
}

test('timeout returns only after the recorded child PID is gone; a following call works', () => pidCase('timeout'))
test('cancellation returns only after the recorded child PID is gone; a following call works', () => pidCase('cancelled'))
