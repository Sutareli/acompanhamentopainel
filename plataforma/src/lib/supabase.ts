import { createClient } from '@supabase/supabase-js'
import { bloqueiaEscrita, MSG_SOMENTE_LEITURA } from './somenteLeitura'
export { definirSomenteLeitura, MSG_SOMENTE_LEITURA } from './somenteLeitura'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** false quando as variáveis de ambiente não foram configuradas */
export const configured = !!url && !!key

// Somente a chave pública (anon). A proteção real dos dados é feita por RLS no banco.
const fetchGuardado: typeof fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const method = init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET')
  if (bloqueiaEscrita(method, href)) {
    return Promise.resolve(new Response(JSON.stringify({ message: MSG_SOMENTE_LEITURA, code: 'VER_COMO' }), { status: 403, headers: { 'Content-Type': 'application/json' } }))
  }
  return fetch(input, init)
}

export const supabase = createClient(url || 'http://localhost', key || 'missing-key', { global: { fetch: fetchGuardado } })
