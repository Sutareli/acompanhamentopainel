import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmtDate, PERFIL_LABEL, PERFIS, Perfil, todayStr } from '../lib/rules'
import { btnG, btnP, inp } from './ui'
import { confirmar } from './Confirm'

/** Novidades da plataforma: no primeiro acesso do dia aparece um aviso com as melhorias ainda não vistas (só as do perfil da pessoa).
 *  O link "Novidades" do menu reabre o histórico; o Analista Sr cadastra e remove novidades ali. */
interface Nov { id: string; titulo: string; descricao: string; perfis: Perfil[]; publicada_em: string }
export const abrirNovidades = () => window.dispatchEvent(new Event('abrir-novidades'))
const CHAVE_DIA = 'novidades-dia'

export default function Novidades({ uid, perfil, admin }: { uid: string; perfil: Perfil; admin: boolean }) {
  const [lista, setLista] = useState<Nov[]>([])
  const [modo, setModo] = useState<'novas' | 'historico' | null>(null)
  const [err, setErr] = useState('')

  // primeiro acesso do dia: mostra o que ainda não foi visto
  useEffect(() => {
    let vivo = true
    ;(async () => {
      try { if (localStorage.getItem(CHAVE_DIA + uid) === todayStr()) return } catch { /* sem armazenamento local */ }
      const l = await supabase.from('novidades_leitura').select('vista_em').eq('user_id', uid).maybeSingle()
      if (l.error) return   // migração 050 ainda não aplicada
      const desde = l.data?.vista_em ?? new Date(Date.now() - 7 * 86400000).toISOString()
      const r = await supabase.from('novidades').select('id,titulo,descricao,perfis,publicada_em').gt('publicada_em', desde).lte('publicada_em', new Date().toISOString()).order('publicada_em', { ascending: false })
      if (!vivo || r.error) return
      const meus = (r.data as Nov[]).filter((n) => n.perfis.includes(perfil))   // cada perfil vê só as suas (o Analista Sr enxerga todas no histórico)
      if (meus.length) { setLista(meus); setModo('novas') } else marcarVisto()
    })()
    const abrir = () => carregarHistorico()
    window.addEventListener('abrir-novidades', abrir)
    return () => { vivo = false; window.removeEventListener('abrir-novidades', abrir) }
  }, [uid])   // eslint-disable-line react-hooks/exhaustive-deps

  async function marcarVisto() {
    try { localStorage.setItem(CHAVE_DIA + uid, todayStr()) } catch { /* ignora */ }
    await supabase.from('novidades_leitura').upsert({ user_id: uid, vista_em: new Date().toISOString() })
  }
  async function carregarHistorico() {
    const r = await supabase.from('novidades').select('id,titulo,descricao,perfis,publicada_em').order('publicada_em', { ascending: false }).limit(60)
    if (r.error) { setErr(/novidades/.test(r.error.message) ? 'As novidades ainda não foram instaladas no banco (migração 050).' : r.error.message); setLista([]) } else { setErr(''); setLista(r.data as Nov[]) }
    setModo('historico')
  }
  function fechar() { if (modo === 'novas') marcarVisto(); setModo(null) }
  if (!modo) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1d2230]/40 p-4" role="dialog" aria-modal="true" aria-label="Novidades" onClick={fechar}>
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-gradient-to-r from-[#26294f] to-[#4f46b5] px-6 py-5 text-white">
          <div className="text-xs font-semibold uppercase tracking-wider text-white/70">{modo === 'novas' ? 'Desde o seu último acesso' : 'Histórico'}</div>
          <h2 className="mt-1 text-xl font-bold">✨ {modo === 'novas' ? 'Novidades na plataforma' : 'Novidades da plataforma'}</h2>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-6 py-4">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {!err && !lista.length && <p className="text-sm text-slate-500">Nenhuma novidade por enquanto.</p>}
          {lista.map((n) => (
            <div key={n.id} className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
              <span className="mt-0.5 h-2.5 w-2.5 flex-none rounded-full bg-[#4f46b5]" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold text-ink">{n.titulo}</h3>
                  <span className="text-[11px] text-slate-400">{fmtDate(n.publicada_em.slice(0, 10))}</span>
                </div>
                {n.descricao && <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-600">{n.descricao}</p>}
                {admin && modo === 'historico' && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                    Para: {n.perfis.map((p) => <span key={p} className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">{PERFIL_LABEL[p]}</span>)}
                    <button className="ml-auto text-slate-400 hover:text-red-600" onClick={async () => { if (!(await confirmar({ titulo: 'Remover esta novidade?', mensagem: n.titulo, confirmar: 'Remover', perigo: true }))) return; const d = await supabase.from('novidades').delete().eq('id', n.id); if (d.error) setErr(d.error.message); else setLista((l) => l.filter((x) => x.id !== n.id)) }}>remover</button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {admin && modo === 'historico' && <NovaNovidade onCriada={(n) => setLista((l) => [n, ...l])} />}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-6 py-3">
          {modo === 'novas' ? <button className="text-xs text-slate-500 underline hover:text-ink" onClick={carregarHistorico}>Ver todas</button> : <span />}
          <button className={btnP} onClick={fechar}>{modo === 'novas' ? 'Entendi' : 'Fechar'}</button>
        </div>
      </div>
    </div>
  )
}

function NovaNovidade({ onCriada }: { onCriada: (n: Nov) => void }) {
  const [aberto, setAberto] = useState(false)
  const [titulo, setTitulo] = useState(''); const [desc, setDesc] = useState('')
  const [perfis, setPerfis] = useState<Perfil[]>([...PERFIS])
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (!aberto) return <button className={btnG + ' w-full'} onClick={() => setAberto(true)}>+ Cadastrar novidade</button>
  async function salvar() {
    if (!titulo.trim()) return setErr('Dê um título.'); if (!perfis.length) return setErr('Escolha ao menos um perfil.')
    setBusy(true); setErr('')
    const r = await supabase.from('novidades').insert({ titulo: titulo.trim(), descricao: desc.trim(), perfis }).select('id,titulo,descricao,perfis,publicada_em').single()
    setBusy(false)
    if (r.error) return setErr(r.error.message)
    onCriada(r.data as Nov); setTitulo(''); setDesc(''); setPerfis([...PERFIS]); setAberto(false)
  }
  return (
    <div className="space-y-2 rounded-xl border border-violet-200 p-3">
      <input className={inp} placeholder="Título (ex.: Filtro por responsável)" maxLength={120} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      <textarea className={inp + ' min-h-[70px]'} placeholder="O que mudou e como usar" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <div className="flex flex-wrap gap-3 text-xs text-slate-600">
        <span className="font-semibold">Quem vê:</span>
        {PERFIS.map((p) => <label key={p} className="flex items-center gap-1"><input type="checkbox" checked={perfis.includes(p)} onChange={(e) => setPerfis((x) => (e.target.checked ? [...x, p] : x.filter((y) => y !== p)))} />{PERFIL_LABEL[p]}</label>)}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex justify-end gap-2"><button className={btnG} onClick={() => setAberto(false)}>Cancelar</button><button className={btnP} disabled={busy} onClick={salvar}>{busy ? 'Salvando…' : 'Publicar'}</button></div>
    </div>
  )
}
