import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Micro, Perfil } from './rules'

export interface Prof { id: string; nome: string; email: string; perfil: Perfil; ativo: boolean; lidera_guardioes?: boolean; edita_metas?: boolean; so_metas?: boolean }

/** Carrega microentregas + perfis e recarrega sozinho quando qualquer usuário altera dados (Realtime). */
export function useMicros() {
  const [rows, setRows] = useState<Micro[]>([])
  const [profiles, setProfiles] = useState<Prof[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  /** O servidor devolve no máximo 1.000 linhas por consulta: busca em páginas até acabar (senão os registros mais recentes ficavam de fora). */
  const buscarTudo = async () => {
    const todas: Micro[] = []
    for (let de = 0; ; de += 1000) {
      const r = await supabase.from('v_microdeliveries').select('*').order('data_target').order('id').range(de, de + 999)
      if (r.error) return { data: null, error: r.error }
      todas.push(...(r.data as Micro[]))
      if ((r.data?.length || 0) < 1000) return { data: todas, error: null }
    }
  }

  const reload = useCallback(async () => {
    const [m, p] = await Promise.all([
      buscarTudo(),
      supabase.from('profiles').select('id,nome,email,perfil,ativo,excluido_em,lidera_guardioes,edita_metas,so_metas').order('nome'),
    ])
    if (m.error || p.error) setError('Não foi possível carregar os dados: ' + (m.error || p.error)!.message)
    else { setRows(m.data as Micro[]); setProfiles((p.data as (Prof & { excluido_em: string | null })[]).filter((x) => !x.excluido_em)); setError('') }
    setLoading(false)
  }, [])

  useEffect(() => {
    reload()
    const ch = supabase.channel('micro-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'microdeliveries' }, () => reload())
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [reload])

  return { rows, profiles, loading, error, reload }
}
