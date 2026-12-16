import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseDiagnostics } from '../dist/diagnostics.js'
import { renderResult } from '../dist/tool-output.js'

test('Windows paths, CRLF and continuation lines retain a complete message', () => {
  const output = 'C:\\project with spaces\\Demo.lean:2:2: error: Type mismatch\r\n  True.intro\r\nhas type\r\n  True\r\n'
  const [message] = parseDiagnostics(output)
  assert.equal(message.file, 'C:\\project with spaces\\Demo.lean')
  assert.equal(message.line, 2)
  assert.equal(message.column, 2)
  assert.match(message.message, /True.intro\nhas type\n  True/)
})
test('separate diagnostics keep their own severity and text', () => {
  const result = parseDiagnostics('Demo.lean:1:0: warning: first\nDemo.lean:2:1: error: second\n  continuation\n')
  assert.equal(result.length, 2)
  assert.equal(result[0].severity, 'warning')
  assert.equal(result[0].message, 'first')
  assert.equal(result[1].message, 'second\n  continuation')
})
test('global messages have no invented source position', () => {
  assert.deepEqual(parseDiagnostics('error: unavailable import\n'), [{ file: null, line: null, column: null, severity: 'error', message: 'unavailable import' }])
})
test('colored output is readable and unknown text is not invented into a diagnostic', () => {
  assert.equal(parseDiagnostics('\u001b[31mDemo.lean:1:1: error: issue\u001b[0m')[0].message, 'issue')
  assert.deepEqual(parseDiagnostics('unrecognized toolchain output'), [])
})
test('compiler feedback includes location and asks for verification after a proof correction', () => {
  const text = renderResult({ status: 'compilation_failed', diagnostics: parseDiagnostics('Demo.lean:2:2: error: Type mismatch'), stdout: '', stderr: '' })
  assert.match(text, /Demo.lean:2:2/)
  assert.match(text, /再次调用 lean_check/)
  assert.match(text, /命题不变/)
})

test('successful checks show warnings without turning them into errors', () => {
  const base = { status: 'success', durationMs: 20, diagnostics: [] }
  assert.equal(renderResult(base), 'Lean4 检查通过。退出码 0，耗时 20 ms。')
  const diagnostics = parseDiagnostics('info: unrelated\nPlaceholder.lean:1:8: warning: declaration uses sorry')
  const text = renderResult({ ...base, diagnostics })
  assert.match(text, /检查通过.*1 条警告/)
  assert.match(text, /Placeholder.lean:1:8 \[warning\]\ndeclaration uses sorry/)
  assert.doesNotMatch(text, /unrelated/)
  const many = renderResult({ ...base, diagnostics: Array(6).fill(diagnostics[1]) })
  assert.match(many, /6 条警告（仅展示前 5 条）/)
  assert.equal(many.match(/\[warning\]/g).length, 5)
})
