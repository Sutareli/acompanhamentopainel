/** Caixa de ideias (post-it): anotações rápidas que a pessoa distribui depois no To do diário. */
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface Ideia { id: string; texto: string; criado_em: string }
const EVENTO = 'caixa-ideias-mudou'
export const avisarMudanca = () => window.dispatchEvent(new Event(EVENTO))

/** Cada linha vira uma ideia (linhas vazias são ignoradas; até 500 caracteres cada). */
export function linhasDeIdeia(texto: string): string[] {
  return texto.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).map((l) => l.slice(0, 500))
}
export async function anotar(uid: string, texto: string): Promise<number> {
  const linhas = linhasDeIdeia(texto); if (!linhas.length) return 0
  const r = await supabase.from('caixa_ideias').insert(linhas.map((t) => ({ user_id: uid, texto: t })))
  if (r.error) throw new Error(/caixa_ideias/.test(r.error.message) ? 'A Caixa de ideias ainda não foi instalada no banco (migração 048).' : r.error.message)
  avisarMudanca(); return linhas.length
}
export async function listarIdeias(): Promise<Ideia[]> {
  const r = await supabase.from('caixa_ideias').select('id,texto,criado_em').order('criado_em')
  if (r.error) return []
  return r.data as Ideia[]
}
/** Quantidade de ideias esperando na caixa (atualiza quando o post-it ou o To do mexem nela). */
export function useContagemIdeias(ativo: boolean): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!ativo) return
    let vivo = true
    const contar = async () => { const r = await supabase.from('caixa_ideias').select('id', { count: 'exact', head: true }); if (vivo && !r.error) setN(r.count ?? 0) }
    contar()
    window.addEventListener(EVENTO, contar); window.addEventListener('focus', contar)
    return () => { vivo = false; window.removeEventListener(EVENTO, contar); window.removeEventListener('focus', contar) }
  }, [ativo])
  return n
}
