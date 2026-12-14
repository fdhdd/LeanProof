import { spawn, type ChildProcess } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { parseDiagnostics, type Diagnostic } from './diagnostics.js'

export type CheckStatus = 'success' | 'compilation_failed' | 'execution_error' | 'timeout' | 'cancelled'

/** Request shared by the independent CLI and DSH lean_check tool. */
export interface CheckRequest {
  projectDir: string
  filePath: string
  timeoutMs?: number
}

/** Execution policy supplied by the caller, never inferred from Lean source. */
export interface CheckOptions {
  signal?: AbortSignal
  executable?: string
  argumentPrefix?: readonly string[]
  maxOutputBytes?: number
}

/** Process result with recognized diagnostics and original process output. */
export interface CheckResult {
  status: CheckStatus
  exitCode: number | null
  diagnostics: Diagnostic[]
  stdout: string
  stderr: string
  durationMs: number
  message: string
  outputTruncated: boolean
  cleanupError: string | null
  command: { executable: string; args: string[]; cwd: string } | null
}

interface ExecutionSpec {
  cwd: string
  file: string
  timeoutMs: number
  executable: string
  argumentPrefix: readonly string[]
  maxOutputBytes: number
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function resolveRequest(request: CheckRequest, options: CheckOptions): Promise<ExecutionSpec> {
  if (typeof request.projectDir !== 'string' || !path.isAbsolute(request.projectDir)) {
    throw new Error('projectDir must be an absolute project directory.')
  }
  if (typeof request.filePath !== 'string' || !request.filePath || path.isAbsolute(request.filePath)) {
    throw new Error('filePath must be a non-empty path relative to the project directory.')
  }
  if (path.extname(request.filePath).toLowerCase() !== '.lean') throw new Error('filePath must end in .lean.')
  const timeoutMs = request.timeoutMs ?? 10000
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new Error('timeoutMs must be an integer between 1 and 60000.')
  }
  const maxOutputBytes = options.maxOutputBytes ?? 1048576
  if (!Number.isInteger(maxOutputBytes) || maxOutputBytes < 1) throw new Error('maxOutputBytes must be a positive integer.')
  const executable = options.executable ?? 'lake'
  if (!executable.trim() || executable.includes('\0')) throw new Error('The execution command must be non-empty and contain no NUL.')
  const cwd = await realpath(request.projectDir)
  if (!(await stat(cwd)).isDirectory()) throw new Error('projectDir is not a directory.')
  const file = await realpath(path.resolve(cwd, request.filePath))
  const relative = path.relative(cwd, file)
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('The file must remain inside projectDir, including after resolving symbolic links.')
  }
  if (!(await stat(file)).isFile()) throw new Error('filePath is not a regular file.')
  return {
    cwd, file, timeoutMs, maxOutputBytes,
    executable,
    argumentPrefix: options.argumentPrefix ?? ['env', 'lean'],
  }
}

/** Terminates only this invocation's process group; resolves after the terminator exits. */
function terminate(child: ChildProcess): Promise<string | null> {
  if (!child.pid) return Promise.resolve(null)
  if (process.platform !== 'win32') {
    try { process.kill(-child.pid, 'SIGKILL'); return Promise.resolve(null) }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return Promise.resolve(null)
      child.kill('SIGKILL')
      return Promise.resolve(errorMessage(error))
    }
  }
  return new Promise(resolve => {
    const killer = spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'),
      ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', shell: false })
    killer.once('error', error => { child.kill('SIGKILL'); resolve(errorMessage(error)) })
    killer.once('close', code => {
      if (code === 0 || child.exitCode !== null || child.signalCode !== null) resolve(null)
      else { child.kill('SIGKILL'); resolve(`taskkill exited with code ${code}.`) }
    })
  })
}

/**
 * Checks a single file without editing it. Returned failures distinguish compiler outcomes from execution failures.
 * @param request Project, relative file path and optional per-call timeout.
 * @param options Cancellation and configured process launch settings; argumentPrefix enables deterministic execution tests.
 * @returns A result after the child exits and requested cleanup completes.
 */
export async function checkFile(request: CheckRequest, options: CheckOptions = {}): Promise<CheckResult> {
  const started = performance.now()
  const base: CheckResult = {
    status: 'execution_error', exitCode: null, diagnostics: [], stdout: '', stderr: '', durationMs: 0,
    message: '', outputTruncated: false, cleanupError: null, command: null,
  }
  const finish = (result: CheckResult): CheckResult => ({ ...result, durationMs: Math.round(performance.now() - started) })
  if (options.signal?.aborted) return finish({ ...base, status: 'cancelled', message: 'Cancelled before execution.' })
  let spec: ExecutionSpec
  try { spec = await resolveRequest(request, options) }
  catch (error) { return finish({ ...base, message: errorMessage(error) }) }
  if (options.signal?.aborted) return finish({ ...base, status: 'cancelled', message: 'Cancelled before execution.' })
  const args = [...spec.argumentPrefix, path.relative(spec.cwd, spec.file)]
  return runLake(spec, args, options.signal)
}

/** Only internal callers choose the Lake subcommand. */
export function runLake(spec: Pick<ExecutionSpec, 'cwd'|'executable'|'maxOutputBytes'|'timeoutMs'>,
  args: string[], abort?: AbortSignal, input?: string): Promise<CheckResult> {
  const started = performance.now()
  const base: CheckResult = {
    status:'execution_error', exitCode:null, diagnostics:[], stdout:'', stderr:'', durationMs:0,
    message:'', outputTruncated:false, cleanupError:null, command:null,
  }
  if (abort?.aborted) return Promise.resolve({...base,status:'cancelled',message:'Cancelled before start.'})
  const finish = (result: CheckResult) => ({...result,durationMs:Math.round(performance.now()-started)})
  const command = { executable: spec.executable, args, cwd: spec.cwd }
  return new Promise(resolve => {
    const child = spawn(spec.executable, args, {
      cwd: spec.cwd, shell: false, windowsHide: true, detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    child.stdin.on('error', () => {}) // A failed child may close stdin early.
    child.stdin.end(input)
    const chunks: { stdout: Buffer[]; stderr: Buffer[] } = { stdout: [], stderr: [] }
    const sizes = { stdout: 0, stderr: 0 }
    let reason: CheckStatus | undefined
    let message = ''
    let truncated = false
    let launchFailed = false
    let termination: Promise<string | null> | undefined
    const stop = (status: CheckStatus, explanation: string) => {
      if (reason) return
      reason = status
      message = explanation
      termination = terminate(child)
    }
    const collect = (stream: 'stdout' | 'stderr', chunk: Buffer) => {
      const remaining = Math.max(0, spec.maxOutputBytes - sizes[stream])
      if (remaining) chunks[stream].push(chunk.subarray(0, remaining))
      sizes[stream] += chunk.length
      if (chunk.length > remaining) {
        truncated = true
        stop('execution_error', `Output exceeded ${spec.maxOutputBytes} bytes per stream; execution stopped.`)
      }
    }
    child.stdout.on('data', (chunk: Buffer) => collect('stdout', chunk))
    child.stderr.on('data', (chunk: Buffer) => collect('stderr', chunk))
    child.once('error', error => { launchFailed = true; reason = 'execution_error'; message = errorMessage(error) })
    const timer = setTimeout(() => stop('timeout', `Execution exceeded ${spec.timeoutMs} ms.`), spec.timeoutMs)
    const cancel = () => stop('cancelled', 'Execution cancelled by the caller.')
    abort?.addEventListener('abort', cancel, { once: true })
    if (abort?.aborted) cancel()
    child.once('close', async (code, signal) => {
      clearTimeout(timer)
      abort?.removeEventListener('abort', cancel)
      const cleanupError = termination ? await termination : null
      const status = reason ?? (code === 0 ? 'success' : code !== null ? 'compilation_failed' : 'execution_error')
      const defaultMessage = status === 'success' ? 'Lean4 check passed.'
        : status === 'compilation_failed' ? 'Lean4 check failed.' : `Process ended without an exit code (signal: ${signal}).`
      const stdout = Buffer.concat(chunks.stdout).toString('utf8')
      const stderr = Buffer.concat(chunks.stderr).toString('utf8')
      resolve(finish({
        ...base, status, exitCode: launchFailed ? null : code, command, cleanupError, outputTruncated: truncated,
        stdout, stderr, diagnostics: [...parseDiagnostics(stdout), ...parseDiagnostics(stderr)],
        message: message || defaultMessage,
      }))
    })
  })
}
