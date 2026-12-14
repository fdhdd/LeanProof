/** A recognized Lean diagnostic; raw output remains in the execution result. */
export interface Diagnostic {
  file: string | null
  line: number | null
  column: number | null
  severity: 'error' | 'warning' | 'information'
  message: string
}

/** Parses common Lean text messages, Windows paths and continuation lines from one stream. */
export function parseDiagnostics(output: string): Diagnostic[] {
  const result: Diagnostic[] = []
  let current: Diagnostic | undefined
  const flush = () => {
    if (current) { current.message = current.message.trimEnd(); result.push(current); current = undefined }
  }
  for (const raw of output.replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    const positioned = /^(.*):(\d+):(\d+):\s*(error|warning|information|info):[ \t]*(.*)$/.exec(raw)
    const global = /^(error|warning|information|info):[ \t]*(.*)$/.exec(raw)
    if (positioned || global) {
      flush()
      const severity = positioned?.[4] ?? global![1]
      current = {
        file: positioned ? positioned[1] : null,
        line: positioned ? Number(positioned[2]) : null,
        column: positioned ? Number(positioned[3]) : null,
        severity: severity === 'info' ? 'information' : severity as Diagnostic['severity'],
        message: positioned ? positioned[5] : global![2],
      }
    } else if (current) current.message += '\n' + raw
  }
  flush()
  return result
}
