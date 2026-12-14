import { writeFileSync } from 'node:fs'
const mode = process.argv[2]
if (mode === 'wait') {
  if (process.env.LEANPROOF_PID_FILE) writeFileSync(process.env.LEANPROOF_PID_FILE, String(process.pid))
  setInterval(() => {}, 1000)
} else if (mode === 'flood') {
  setInterval(() => process.stdout.write('x'.repeat(4096)), 1)
} else {
  console.log(JSON.stringify({ cwd: process.cwd(), file: process.argv.at(-1) }))
}
