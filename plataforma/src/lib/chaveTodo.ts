import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './supabase'

/** Chave do To do unificado (migração 066): 'desligado' = To do com blocos + tela Atividades; 'piloto' = lista única só para quem está em pilotos; 'todos' = lista única. */
export type ModoTodo = 'desligado' | 'piloto' | 'todos'
export interface ChaveTodo { modo: ModoTodo; pilotos: string[] }
interface Estado { chave: ChaveTodo; pronto: boolean; instalada: boolean; ativo: boolean }

let estado: Estado = { chave: { modo: 'desligado', pilotos: [] }, pronto: false, instalada: false, ativo: false }
let usuario: string | undefined
const ouvintes = new Set<() => void>()
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
function publicar(p: Partial<Estado>) {
  const e = { ...estado, ...p }
  e.ativo = e.chave.modo === 'todos' || (e.chave.modo === 'piloto' && !!usuario && e.chave.pilotos.includes(usuario))
  if (JSON.stringify(e) === JSON.stringify(estado)) return
  estado = e; ouvintes.forEach((f) => f())
}

export async function lerChave() {
  const r = await supabase.from('todo_unificado_config').select('modo,pilotos').maybeSingle()
  if (r.error || !r.data) {
    // Banco sem a migração 066 (ou falha de rede na primeira leitura): versão anterior. Depois de carregada, uma falha passageira não troca a tela da pessoa.
    if (!estado.pronto || r.error?.code === '42P01' || r.error?.code === 'PGRST205') publicar({ pronto: true, instalada: false, chave: { modo: 'desligado', pilotos: [] } })
    return
  }
  publicar({ pronto: true, instalada: true, chave: r.data as ChaveTodo })
}
export async function gravarChave(uid: string, chave: ChaveTodo): Promise<string | null> {
  const r = await supabase.from('todo_unificado_config').update({ ...chave, alterado_por: uid, alterado_em: new Date().toISOString() }).eq('id', true).select('modo')
  if (r.error) return r.error.message
  if (!r.data?.length) return 'Você não tem permissão para mudar esta opção.'
  await lerChave(); return null
}

/** Usado uma vez no App: lê a chave ao entrar e sempre que a pessoa volta para a aba (assim a troca chega a quem já está com a tela aberta). */
export function useCarregarChave(uid: string | undefined) {
  useEffect(() => {
    usuario = uid; publicar({})
    if (!uid) return
    lerChave()
    window.addEventListener('focus', lerChave)
    return () => window.removeEventListener('focus', lerChave)
  }, [uid])
  return useChaveTodo()
}
export const useChaveTodo = () => useSyncExternalStore(assinar, () => estado)
