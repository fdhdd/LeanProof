import type { CheckResult } from './checker.js'

/** JSON output declaration for the DSH registry. */
export const resultSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    status: { type: 'string', required: true, enum: ['success', 'compilation_failed', 'execution_error', 'timeout', 'cancelled'] },
    exitCode: { required: true, oneOf: [{ type: 'integer' }, { type: 'null' }] },
    diagnostics: { type: 'array', required: true, items: {
      type: 'object', additionalProperties: false, properties: {
        file: { required: true, oneOf: [{ type: 'string' }, { type: 'null' }] },
        line: { required: true, oneOf: [{ type: 'integer' }, { type: 'null' }] },
        column: { required: true, oneOf: [{ type: 'integer' }, { type: 'null' }] },
        severity: { type: 'string', required: true, enum: ['error', 'warning', 'information'] },
        message: { type: 'string', required: true },
      },
    } },
    stdout: { type: 'string', required: true }, stderr: { type: 'string', required: true },
    durationMs: { type: 'integer', required: true }, message: { type: 'string', required: true },
    outputTruncated: { type: 'boolean', required: true },
    cleanupError: { required: true, oneOf: [{ type: 'string' }, { type: 'null' }] },
    command: { required: true, oneOf: [{ type: 'object', additionalProperties: false, properties: {
      executable: { type: 'string', required: true }, args: { type: 'array', required: true, items: { type: 'string' } },
      cwd: { type: 'string', required: true },
    } }, { type: 'null' }] },
  },
} as const

/** Renders bounded model feedback; full process output remains in the canonical result. */
export function renderResult(result: CheckResult): string {
  const format = (items: CheckResult["diagnostics"]) => items.slice(0, 5).map(d =>
    `${d.file ?? 'Lean4'}${d.line === null ? '' : `:${d.line}:${d.column}`} [${d.severity}]\n${d.message.slice(0, 1200)}`).join('\n\n')
  if (result.status === 'success') {
    const summary = `Lean4 检查通过。退出码 0，耗时 ${result.durationMs} ms。`
    const warnings = result.diagnostics.filter(d => d.severity === 'warning')
    if (!warnings.length) return summary
    const limit = warnings.length > 5 ? '（仅展示前 5 条）' : ''
    return `${summary}共 ${warnings.length} 条警告${limit}。\n${format(warnings)}`
  }
  if (result.status === 'compilation_failed') {
    const details = format(result.diagnostics)
    return 'Lean4 检查未通过（compilation_failed）。\n' +
      (details || (result.stdout + '\n' + result.stderr).slice(0, 2000)) +
      '\n请先定位问题；修正后再次调用 lean_check 验证。修正证明时保持目标命题不变。'
  }
  return `${result.status}: ${result.message}\n请先处理运行环境、输入或取消状态，再发起检查。` +
    (result.cleanupError ? '\n资源清理异常：' + result.cleanupError : '')
}
