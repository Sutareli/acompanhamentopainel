import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../lib/supabase'
import type { Prof } from '../lib/useMicros'
import { PERFIL_LABEL, PERFIS, type Perfil } from '../lib/rules'

/** Faixa fixa no topo enquanto o gestor vê a plataforma como outra pessoa. */
export function FaixaVerComo() {
  const { verComo, setVerComo } = useAuth()
  if (!verComo) return null
  return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-400 px-3 py-1.5 text-center text-sm text-amber-950 shadow md:ml-56">
      <span>👁 Você está vendo a plataforma como <b>{verComo.nome}</b> ({PERFIL_LABEL[verComo.perfil]}{verComo.lidera_guardioes ? ' · líder dos guardiões' : ''}). Somente visualização: nada é salvo.</span>
      <button onClick={() => setVerComo(null)} className="rounded-md bg-amber-950 px-3 py-0.5 text-xs font-semibold text-amber-50 hover:bg-black">Voltar para a minha visão</button>
    </div>
  )
}

/** Janela para escolher de quem é a visão (lista as pessoas ativas agrupadas por perfil). */
export function EscolherVerComo({ onClose, onEscolhido }: { onClose: () => void; onEscolhido: () => void }) {
  const { realProfile, setVerComo } = useAuth()
  const [pessoas, setPessoas] = useState<Prof[] | null>(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  useEffect(() => {
    supabase.from('profiles').select('id,nome,email,perfil,ativo,lidera_guardioes,edita_metas,so_metas').eq('ativo', true).order('nome').then(({ data, error }) => {
      if (error) setErro(error.message); else setPessoas(((data as Prof[]) || []).filter((p) => p.id !== realProfile?.id))
    })
  }, [realProfile?.id])
  const filtradas = (pessoas || []).filter((p) => !busca.trim() || p.nome.toLowerCase().includes(busca.trim().toLowerCase()))
  const ordem: Perfil[] = ['analista', 'guardiao', 'analista_sr', 'gerente', 'diretor'].filter((k) => PERFIS.includes(k as Perfil)) as Perfil[]
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Ver como">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">👁 Ver como</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-ink" aria-label="Fechar">✕</button>
        </div>
        <p className="mb-3 text-sm text-slate-500">Escolha a pessoa: a plataforma mostra só os menus, telas e dados que ela enxerga. Nada é salvo enquanto você estiver nesse modo.</p>
        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome…" className="mb-3 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        {!pessoas && !erro && <p className="text-sm text-slate-500">Carregando…</p>}
        {ordem.map((perfil) => {
          const grupo = filtradas.filter((p) => p.perfil === perfil)
          if (!grupo.length) return null
          return (
            <div key={perfil} className="mb-3">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{PERFIL_LABEL[perfil]}</div>
              {grupo.map((p) => (
                <button key={p.id} onClick={() => { setVerComo(p); onEscolhido() }}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100">
                  <span>{p.nome}</span>
                  {p.lidera_guardioes && <span className="text-[11px] text-slate-500">líder dos guardiões</span>}
                </button>
              ))}
            </div>
          )
        })}
        {pessoas && !filtradas.length && <p className="text-sm text-slate-500">Ninguém encontrado.</p>}
      </div>
    </div>
  )
}
