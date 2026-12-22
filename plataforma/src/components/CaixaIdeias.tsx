import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { addDays, BLOCK_COLORS, BLOCK_ICONS, fmtDate, todayStr } from '../lib/rules'
import { avisarMudanca, Ideia, listarIdeias } from '../lib/caixaIdeias'

interface BlocoMin { id: string; numero: number; nome: string; daily_tasks: { ordem: number; grupo: string | null }[] }

/** Caixa de ideias do To do diário: o que foi anotado no post-it espera aqui até ir para um bloco do dia ou para outra data. */
export default function CaixaIdeias({ uid, blocos, onMudou, onMandar }: {
  uid: string; blocos: BlocoMin[]; onMudou: () => void
  onMandar?: (texto: string, data: string) => Promise<string | null>   // To do unificado: sem blocos, a ideia vira tarefa na data escolhida (devolve o erro, se houver)
}) {
  const [ideias, setIdeias] = useState<Ideia[]>([])
  const [err, setErr] = useState('')
  const [outroDia, setOutroDia] = useState<Record<string, { data: string; bloco: number }>>({})
  const carregar = useCallback(async () => setIdeias(await listarIdeias()), [])
  useEffect(() => {
    carregar()
    const f = () => carregar()
    window.addEventListener('caixa-ideias-mudou', f)
    return () => window.removeEventListener('caixa-ideias-mudou', f)
  }, [carregar])
  if (!ideias.length) return null
  const amanha = addDays(todayStr(), 1)

  async function feito(id: string, erro?: string | null) {
    if (erro) { setErr(erro); return }
    const d = await supabase.from('caixa_ideias').delete().eq('id', id)
    if (d.error) { setErr(d.error.message); return }
    setErr(''); setIdeias((l) => l.filter((x) => x.id !== id)); avisarMudanca(); onMudou()
  }
  async function paraBloco(i: Ideia, b: BlocoMin) {
    const t = b.daily_tasks
    const r = await supabase.from('daily_tasks').insert({ user_id: uid, block_id: b.id, descricao: i.texto, pontual: true, ordem: t.length ? Math.max(...t.map((x) => x.ordem)) + 1 : 0 })
    await feito(i.id, r.error?.message)
  }
  async function paraData(i: Ideia) {
    const o = outroDia[i.id]; if (!o?.data || o.data < amanha) { setErr('Escolha uma data a partir de amanhã.'); return }
    if (onMandar) { await feito(i.id, await onMandar(i.texto, o.data)); return }
    const r = await supabase.from('atividades_futuras').insert({ user_id: uid, bloco_numero: o.bloco, data_alvo: o.data, descricao: i.texto })
    await feito(i.id, r.error?.message)
    setOutroDia(({ [i.id]: _x, ...resto }) => resto)
  }
  async function editar(i: Ideia, texto: string) {
    const v = texto.replace(/\s+/g, ' ').trim(); if (!v || v === i.texto) return
    const r = await supabase.from('caixa_ideias').update({ texto: v }).eq('id', i.id)
    if (r.error) setErr(r.error.message); else setIdeias((l) => l.map((x) => (x.id === i.id ? { ...x, texto: v } : x)))
  }
  async function descartar(i: Ideia) { await feito(i.id) }

  return (
    <section className="rounded-lg border border-amber-200 bg-[#FFFBE6] p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-amber-950">📝 Caixa de ideias <span className="ml-1 rounded-full bg-amber-200 px-2 py-0.5 text-xs text-amber-900">{ideias.length}</span></h2>
        <span className="text-xs text-amber-900/70">Anotadas no post-it (Alt+N). {onMandar ? 'Mande cada uma para a lista de hoje ou para outro dia.' : 'Mande cada uma para um bloco de hoje ou para outro dia.'}</span>
      </div>
      {err && <p className="mb-2 text-xs text-red-700">{err}</p>}
      <ul className="space-y-2">
        {ideias.map((i) => {
          const o = outroDia[i.id]
          return (
            <li key={i.id} className="rounded-md border border-amber-200/80 bg-white/80 p-2.5">
              <div className="flex items-start gap-2">
                <input defaultValue={i.texto} maxLength={500} aria-label="Ideia" onBlur={(e) => editar(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                  className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-sm text-ink outline-none focus:bg-amber-50" />
                <span className="shrink-0 pt-1 text-[11px] text-slate-400">{fmtDate(i.criado_em.slice(0, 10))}</span>
                <button className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Descartar a ideia" onClick={() => descartar(i)}>×</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500">Mandar para:</span>
                {onMandar && <button onClick={async () => feito(i.id, await onMandar(i.texto, todayStr()))} className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs text-ink hover:bg-slate-50">Hoje</button>}
                {blocos.map((b) => (
                  <button key={b.id} onClick={() => paraBloco(i, b)} title={`Adicionar ao bloco ${b.numero}. ${b.nome} de hoje`}
                    className="rounded-full border bg-white px-2.5 py-0.5 text-xs text-ink hover:bg-slate-50" style={{ borderColor: BLOCK_COLORS[b.numero - 1] }}>
                    {BLOCK_ICONS[b.numero - 1]} {b.numero}. {b.nome}
                  </button>
                ))}
                {!o ? (
                  <button className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs text-slate-600 hover:bg-slate-50" onClick={() => setOutroDia((m) => ({ ...m, [i.id]: { data: amanha, bloco: blocos[0]?.numero ?? 1 } }))}>📅 Outro dia</button>
                ) : (
                  <span className="flex flex-wrap items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-xs">
                    <input type="date" min={amanha} value={o.data} onChange={(e) => setOutroDia((m) => ({ ...m, [i.id]: { ...o, data: e.target.value } }))} className="bg-transparent text-xs" aria-label="Data" />
                    {!onMandar && <select value={o.bloco} onChange={(e) => setOutroDia((m) => ({ ...m, [i.id]: { ...o, bloco: +e.target.value } }))} className="bg-transparent text-xs" aria-label="Bloco">
                      {blocos.map((b) => <option key={b.numero} value={b.numero}>{b.numero}. {b.nome}</option>)}
                    </select>}
                    <button className="rounded-full bg-[#26294f] px-2 py-0.5 font-semibold text-white" onClick={() => paraData(i)}>Agendar</button>
                    <button className="px-1 text-slate-400 hover:text-ink" onClick={() => setOutroDia(({ [i.id]: _x, ...resto }) => resto)} aria-label="Cancelar">×</button>
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
