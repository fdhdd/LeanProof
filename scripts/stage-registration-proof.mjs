import assert from 'node:assert/strict'
export const name='stage-registration-proof'
export const inject=['tools']
export async function apply(ctx){
  const deadline=Date.now()+5000
  while(!ctx.tools.get('lean_check')&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20))
  assert.equal(ctx.tools.definitions().filter(tool=>tool.name==='lean_check').length,1)
  console.log('[Stage05] lean_check registered exactly once')
}
