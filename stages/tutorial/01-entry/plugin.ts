import type { Context } from '@deepseek-ai/cordis'
export const name = 'leanproof-entry'
export function apply(ctx: Context): void {
  ctx.effect(() => {
    console.log('[Stage01] initialized')
    return () => { console.log('[Stage01] disposed') }
  })
}
