import { copyFile } from 'node:fs/promises'
await copyFile(new URL('../demo/Failure.lean', import.meta.url), new URL('../demo/Demo.lean', import.meta.url))
console.log('Demo.lean reset to the invalid proof. The theorem remains 1 + 1 = 2.')
