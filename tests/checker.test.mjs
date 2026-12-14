import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { checkFile } from '../dist/checker.js'

const projectDir = path.resolve('demo')
const fixture = path.resolve('tests/fixtures/process.mjs')
const launch = (mode, extra = {}) => ({ executable: process.execPath, argumentPrefix: [fixture, mode], ...extra })
const request = { projectDir, filePath: 'Success.lean', timeoutMs: 30000 }

test('real Lean accepts the valid proof', async () => {
  const result = await checkFile(request)
  assert.equal(result.status, 'success', result.stderr + result.stdout)
  assert.equal(result.exitCode, 0)
  assert.equal(result.outputTruncated, false)
})
test('real Lean rejects an invalid proof without changing the theorem', async () => {
  const result = await checkFile({ ...request, filePath: 'Failure.lean' })
  assert.equal(result.status, 'compilation_failed')
  assert.notEqual(result.exitCode, 0)
  assert.match(result.stdout + result.stderr, /error|mismatch/i)
})
test('missing input and directory escape fail before launching', async () => {
  assert.equal((await checkFile({ ...request, filePath: 'Missing.lean' })).status, 'execution_error')
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'LeanProof escape '))
  try {
    const project = path.join(temporary, 'project')
    await mkdir(project)
    await copyFile(path.join(projectDir, 'Success.lean'), path.join(temporary, 'outside.lean'))
    const result = await checkFile({ projectDir: project, filePath: '../outside.lean' })
    assert.equal(result.status, 'execution_error')
    assert.equal(result.command, null)
    assert.match(result.message, /inside projectDir/)
  } finally {
    assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep))
    await rm(temporary, { recursive: true, force: true })
  }
})
test('invalid timeout is an execution error', async () => {
  for (const timeoutMs of [0, -1, NaN, 60001]) {
    assert.equal((await checkFile({ ...request, timeoutMs })).status, 'execution_error')
  }
})
test('a missing executable reports a start failure', async () => {
  const result = await checkFile(request, { executable: 'leanproof-command-that-does-not-exist' })
  assert.equal(result.status, 'execution_error')
  assert.equal(result.exitCode, null)
})
test('timeout cleans up the child, then the next check can run', async () => {
  const result = await checkFile({ ...request, timeoutMs: 250 }, launch('wait'))
  assert.equal(result.status, 'timeout')
  assert.equal(result.cleanupError, null)
  assert.equal((await checkFile(request, launch('echo'))).status, 'success')
})
test('cancellation and pre-cancellation return their own state', async () => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 250)
  const result = await checkFile(request, launch('wait', { signal: controller.signal }))
  clearTimeout(timer)
  assert.equal(result.status, 'cancelled')
  assert.equal(result.cleanupError, null)
  assert.equal((await checkFile(request, { signal: AbortSignal.abort() })).status, 'cancelled')
})
test('excess output is bounded and stops execution', async () => {
  const result = await checkFile(request, launch('flood', { maxOutputBytes: 256 }))
  assert.equal(result.status, 'execution_error')
  assert.equal(result.outputTruncated, true)
  assert.ok(Buffer.byteLength(result.stdout) <= 256)
})
test('paths containing spaces are passed as one argument', async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'LeanProof test '))
  try {
    const project = path.join(temporary, 'project with spaces')
    await mkdir(project)
    await copyFile(path.join(projectDir, 'Success.lean'), path.join(project, 'proof with spaces.lean'))
    const result = await checkFile({ projectDir: project, filePath: 'proof with spaces.lean' }, launch('echo'))
    assert.equal(result.status, 'success')
    assert.equal(JSON.parse(result.stdout).file, 'proof with spaces.lean')
  } finally {
    assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep))
    await rm(temporary, { recursive: true, force: true })
  }
})
