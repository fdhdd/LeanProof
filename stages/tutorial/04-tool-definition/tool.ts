import { defineTool } from '@deepseek-ai/dsh-tools'
import { checkFile } from '../../../src/checker.js'
import { resultSchema, renderResult } from '../../../src/tool-output.js'

// Teaching stage: constructing this definition does not register it.
export function createTool(projectDir: string) {
  return defineTool({
    name: 'lean_check', description: 'Check a Lean4 proof file.',
    parameters: { filePath: { type: 'string', required: true } },
    output: { schema: resultSchema, render: (_args, value) => [{type:'text',text:renderResult(value)}] },
    execute: (args, exec) => checkFile({projectDir,filePath:args.filePath,timeoutMs:30000},{signal:exec.signal}),
  })
}
