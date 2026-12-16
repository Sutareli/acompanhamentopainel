import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { download, todayStr, toCSV } from '../lib/rules'
import { btnG, btnP, btnSm, Card, Chip, Empty, Field, inp, Kpi, Modal, Msg } from '../components/ui'
import {
  calcular, candidataSustentacao, COMPONENTES, Componente, Fase, FASE_LABEL, FAROL_COR, FAROL_LABEL, Farol, inicioMes,
  LinhaSaude, mesAnterior, ResultadoSaude, rotuloMes, sinalDeVolta,
} from '../lib/saude'

/**
 * Índice de Saúde do ROCCO: nota mensal de 0 a 100 por operação da carteira, com farol.
 * Dados do banco: saude_indice(mês) (migração 063) junta o registro do analista com C-SAT e chamados do mês.
 * O cálculo fica em src/lib/saude.ts. Gestão vê todas as operações; o analista vê e registra as da carteira dele.
 */
type Linha = LinhaSaude & { r: ResultadoSaude; hist: { mes: string; r: ResultadoSaude; assertividade: number | null }[] }

const fmt = (v: number | null) => (v === null ? '—' : String(Math.round(v)))
function corNota(v: number | null) { return v === null ? '#94a3b8' : v >= 85 ? FAROL_COR.verde : v >= 70 ? FAROL_COR.amarelo : FAROL_COR.vermelho }

export default function Saude() {
  const { profile } = useAuth()
  const gestor = profile?.perfil === 'analista_sr' || profile?.perfil === 'gerente'
  const [mes, setMes] = useState(inicioMes(todayStr()))
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [analista, setAnalista] = useState('')
  const [farol, setFarol] = useState<'' | Farol>('')
  const [editando, setEditando] = useState<Linha | null>(null)
  const [verRegra, setVerRegra] = useState(false)

  const carregar = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const meses = [mes, mesAnterior(mes), mesAnterior(mes, 2)]
      const res = await Promise.all(meses.map((m) => supabase.rpc('saude_indice', { p_mes: m })))
      const erro = res.find((x) => x.error); if (erro?.error) throw new Error(erro.error.message)
      const porMes = res.map((x) => (x.data || []) as LinhaSaude[])
      const atual = porMes[0].map((l): Linha => {
        const hist = porMes.map((lista, i) => {
          const x = lista.find((y) => y.cliente.toLowerCase() === l.cliente.toLowerCase())
          return { mes: meses[i], r: calcular(x ?? { ...l, registro: null, csat_perf_n: 0, csat_perf_prom: 0, csat_exec_n: 0, csat_exec_prom: 0, ch_total: 0, ch_com_prazo: 0, ch_no_prazo: 0, ch_reincidentes: 0 }), assertividade: x?.registro?.assertividade ?? null }
        })
        return { ...l, r: hist[0].r, hist }
      })
      setLinhas(atual)
    } catch (e: any) { setErr(e.message || 'Falha ao carregar o Índice de Saúde.') }
    setLoading(false)
  }, [mes])
  useEffect(() => { carregar() }, [carregar])

  const analistas = useMemo(() => [...new Map(linhas.filter((l) => l.analista_id).map((l) => [l.analista_id!, l.analista_nome || '—'])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [linhas])
  const filtradas = linhas.filter((l) => (!analista || l.analista_id === analista) && (!farol || l.r.farol === farol))
  const conta = (f: Farol) => linhas.filter((l) => (!analista || l.analista_id === analista) && l.r.farol === f).length
  const ordem: Record<Farol, number> = { vermelho: 0, amarelo: 1, verde: 2, sem_dados: 3 }
  const ordenadas = [...filtradas].sort((a, b) => ordem[a.r.farol] - ordem[b.r.farol] || (a.r.indice ?? 999) - (b.r.indice ?? 999) || a.cliente.localeCompare(b.cliente))
  const podeEditar = (l: Linha) => gestor || l.analista_id === profile?.id
  const pendentes = linhas.filter((l) => podeEditar(l) && !l.registro?.assertividade && l.registro?.assertividade !== 0).length

  function exportar() {
    download(`indice-saude-${mes.slice(0, 7)}.csv`, toCSV([
      ['Operação', 'Analista', 'Índice', 'Farol', ...COMPONENTES.map((c) => c.nome), 'Assertividade (%)', 'Fase', 'Completo', 'Travas', 'Observação'],
      ...ordenadas.map((l) => [l.cliente, l.analista_nome, l.r.indice, FAROL_LABEL[l.r.farol], ...COMPONENTES.map((c) => (l.r.notas[c.k] === null ? '' : Math.round(l.r.notas[c.k] as number))),
        l.registro?.assertividade ?? '', l.registro?.fase ? FASE_LABEL[l.registro.fase] : '', l.r.completo ? 'Sim' : 'Não', l.r.travas.join('; '), l.registro?.observacao ?? '']),
    ]))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-ink">Índice de Saúde do ROCCO</h1>
          <p className="text-sm text-slate-500">Nota mensal de 0 a 100 por operação: qualidade dos dados, aderência, C-SAT, chamados e engajamento. <button className="text-turq underline" onClick={() => setVerRegra(true)}>Como é calculado</button></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={inp + ' !w-auto'} type="month" aria-label="Mês" value={mes.slice(0, 7)} max={todayStr().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value + '-01')} />
          <button className={btnG} onClick={exportar} disabled={!ordenadas.length}>Exportar CSV</button>
        </div>
      </div>
      {err && <Msg kind="erro">{err} <button className="underline" onClick={carregar}>Tentar novamente</button></Msg>}
      {msg && <Msg kind="ok">{msg}</Msg>}
      {!loading && pendentes > 0 && <Msg kind="aviso">{pendentes} operação(ões) sem assertividade registrada em {rotuloMes(mes)}. Sem ela não há índice: use o botão Registrar da linha.</Msg>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['verde', 'amarelo', 'vermelho', 'sem_dados'] as Farol[]).map((f) => (
          <button key={f} className="text-left" onClick={() => setFarol(farol === f ? '' : f)} aria-pressed={farol === f}>
            <Kpi label={FAROL_LABEL[f] + (farol === f ? ' · filtrando' : '')} value={conta(f)} color={FAROL_COR[f]} sub={f === 'sem_dados' ? 'sem assertividade no mês' : 'operações'} />
          </button>
        ))}
      </div>

      {gestor || analistas.length > 1 ? (
        <Card>
          <select className={inp + ' md:!w-72'} value={analista} onChange={(e) => setAnalista(e.target.value)} aria-label="Filtrar por analista">
            <option value="">Todos os analistas</option>{analistas.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </Card>
      ) : null}

      {loading ? <p className="py-10 text-center text-slate-500">Calculando o índice…</p> : !ordenadas.length ? <Card><Empty>Nenhuma operação na carteira{farol ? ' com esse farol' : ''}.</Empty></Card> : (
        <Card className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Operação</th><th className="px-3 py-2 text-left">Índice</th>
                  {COMPONENTES.map((c) => <th key={c.k} className="px-2 py-2 text-center" title={c.ajuda}>{c.nome}</th>)}
                  <th className="px-3 py-2 text-left">3 meses</th><th className="px-3 py-2 text-left">Fase e sinais</th><th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {ordenadas.map((l) => {
                  const fase = l.registro?.fase || null
                  const candidata = fase !== 'sustentacao' && candidataSustentacao(l.hist)
                  const volta = fase === 'sustentacao' || fase === 'assistida' ? sinalDeVolta(l.hist) : null
                  return (
                    <tr key={l.cliente} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-2.5 text-left"><b className="text-ink">{l.cliente}</b><div className="text-xs text-slate-500">{l.analista_nome || 'sem analista'}</div></td>
                      <td className="px-3 py-2.5 text-left">
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-semibold tabular-nums" style={{ color: FAROL_COR[l.r.farol] }}>{l.r.indice ?? '—'}</span>
                          <Chip color={FAROL_COR[l.r.farol]}>{FAROL_LABEL[l.r.farol]}</Chip>
                        </div>
                        {!l.r.completo && l.r.indice !== null && <div className="text-[11px] text-slate-500" title="Componentes sem dado ficam de fora e os pesos se redistribuem">parcial</div>}
                        {l.r.travas.map((t) => <div key={t} className="text-[11px] text-red-700">{t}</div>)}
                      </td>
                      {COMPONENTES.map((c) => <td key={c.k} className="px-2 py-2.5 text-center tabular-nums" title={detalhe(c.k, l)}><span style={{ color: corNota(l.r.notas[c.k]) }} className="font-semibold">{fmt(l.r.notas[c.k])}</span><div className="text-[10px] text-slate-400">{detalhe(c.k, l)}</div></td>)}
                      <td className="px-3 py-2.5">
                        <div className="flex gap-1">{[...l.hist].reverse().map((h) => <span key={h.mes} title={`${rotuloMes(h.mes)}: ${h.r.indice ?? 'sem dados'}`} className="flex h-7 w-9 items-center justify-center rounded text-[10px] font-semibold text-white" style={{ background: FAROL_COR[h.r.farol] }}>{h.r.indice ?? '—'}</span>)}</div>
                        <div className="mt-0.5 flex gap-1 text-[10px] text-slate-400">{[...l.hist].reverse().map((h) => <span key={h.mes} className="w-9 text-center">{rotuloMes(h.mes)}</span>)}</div>
                      </td>
                      <td className="px-3 py-2.5 text-left text-xs">
                        <div className="font-medium text-slate-700">{fase ? FASE_LABEL[fase] : <span className="text-slate-400">fase não informada</span>}</div>
                        {candidata && <div className="mt-1 text-green-700">Candidata à sustentação: 3 meses verdes com assertividade de 95% ou mais</div>}
                        {volta && <div className="mt-1 text-red-700">Sinal de volta ao Laboratório: {volta}</div>}
                        {l.registro?.observacao && <div className="mt-1 max-w-[220px] text-slate-500">{l.registro.observacao}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right">{podeEditar(l) && <button className={btnG + ' ' + btnSm} onClick={() => setEditando(l)}>Registrar</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {editando && <RegistroForm l={editando} mes={mes} onClose={() => setEditando(null)} onSalvo={() => { setEditando(null); setMsg(`Registro de ${editando.cliente} salvo.`); carregar() }} />}
      {verRegra && <ComoCalcula onClose={() => setVerRegra(false)} />}
    </div>
  )
}

/** Texto curto com o dado bruto de cada componente. */
function detalhe(k: Componente, l: Linha): string {
  const r = l.registro
  if (k === 'Q') return r?.assertividade != null ? `${r.assertividade}% assert.` : 'sem registro'
  if (k === 'A') return r?.aderencia != null ? `${r.aderencia}%` : 'sem registro'
  if (k === 'S') return `${l.csat_perf_n} perf · ${l.csat_exec_n} exec`
  if (k === 'C') return l.ch_total ? `${l.ch_no_prazo}/${l.ch_com_prazo} no prazo${l.ch_reincidentes ? ` · ${l.ch_reincidentes} reinc.` : ''}` : 'sem chamados'
  if (!r || (r.embaixador_participou == null && r.foi_aos_labs == null)) return 'sem registro'
  return [r.embaixador_participou ? 'embaixador' : null, r.foi_aos_labs ? 'labs' : null].filter(Boolean).join(' · ') || 'nenhum'
}

function RegistroForm({ l, mes, onClose, onSalvo }: { l: Linha; mes: string; onClose: () => void; onSalvo: () => void }) {
  const r = l.registro
  const [v, setV] = useState({
    assertividade: r?.assertividade != null ? String(r.assertividade) : '', aderencia: r?.aderencia != null ? String(r.aderencia) : '',
    embaixador: r?.embaixador_participou == null ? '' : r.embaixador_participou ? 'sim' : 'nao', labs: r?.foi_aos_labs == null ? '' : r.foi_aos_labs ? 'sim' : 'nao',
    fase: (r?.fase || '') as '' | Fase, observacao: r?.observacao || '',
  })
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const pct = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))
  const bool = (s: string) => (s === '' ? null : s === 'sim')

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const a = pct(v.assertividade), d = pct(v.aderencia)
    if ([a, d].some((x) => x !== null && (Number.isNaN(x) || x < 0 || x > 100))) return setErr('Assertividade e aderência vão de 0 a 100.')
    setBusy(true); setErr('')
    const linha = { cliente: l.cliente, mes, assertividade: a, aderencia: d, embaixador_participou: bool(v.embaixador), foi_aos_labs: bool(v.labs), fase: v.fase || null, observacao: v.observacao.trim() || null }
    const existe = await supabase.from('saude_registros').select('id').eq('cliente', l.cliente).eq('mes', mes).maybeSingle()
    const x = existe.data ? await supabase.from('saude_registros').update(linha).eq('id', (existe.data as { id: string }).id).select('id') : await supabase.from('saude_registros').insert(linha).select('id')
    setBusy(false)
    if (x.error) return setErr(x.error.message)
    if (!x.data?.length) return setErr('Você não tem permissão para registrar esta operação.')
    onSalvo()
  }
  const simNao = (val: string, set: (s: string) => void, label: string) => (
    <Field label={label}><select className={inp} value={val} onChange={(e) => set(e.target.value)}><option value="">Não informado</option><option value="sim">Sim</option><option value="nao">Não</option></select></Field>
  )
  return (
    <Modal title={`${l.cliente} · ${rotuloMes(mes)}`} onClose={onClose}>
      <form onSubmit={salvar} className="space-y-3">
        {err && <Msg kind="erro">{err}</Msg>}
        <p className="text-xs text-slate-500">C-SAT e chamados vêm sozinhos das bases da plataforma. Aqui você registra o que vem do Laboratório e da validação.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Assertividade do mês (%)"><input className={inp} inputMode="decimal" placeholder="ex.: 96,5" value={v.assertividade} onChange={(e) => setV({ ...v, assertividade: e.target.value })} /></Field>
          <Field label="Aderência dos indicadores (%)"><input className={inp} inputMode="decimal" placeholder="ex.: 90" value={v.aderencia} onChange={(e) => setV({ ...v, aderencia: e.target.value })} /></Field>
          {simNao(v.embaixador, (s) => setV({ ...v, embaixador: s }), 'O embaixador participou no mês?')}
          {simNao(v.labs, (s) => setV({ ...v, labs: s }), 'A operação foi aos Laboratórios (ou respondeu a validação)?')}
          <Field label="Fase da operação" className="col-span-2"><select className={inp} value={v.fase} onChange={(e) => setV({ ...v, fase: e.target.value as '' | Fase })}><option value="">Não informada</option>{(Object.keys(FASE_LABEL) as Fase[]).map((f) => <option key={f} value={f}>{FASE_LABEL[f]}</option>)}</select></Field>
          <Field label="Observação (o componente mais baixo e o porquê)" className="col-span-2"><textarea className={inp + ' min-h-[70px]'} maxLength={1000} value={v.observacao} onChange={(e) => setV({ ...v, observacao: e.target.value })} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnG} onClick={onClose}>Cancelar</button>
          <button className={btnP} disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}

function ComoCalcula({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Como o índice é calculado" onClose={onClose} wide>
      <div className="space-y-3 text-sm">
        <p>Índice = 35% Qualidade + 15% Aderência + 20% C-SAT + 20% Chamados + 10% Engajamento, arredondado.</p>
        <ul className="list-disc space-y-1 pl-5">{COMPONENTES.map((c) => <li key={c.k}><b>{c.nome}:</b> {c.ajuda}</li>)}</ul>
        <p><b>Faixas:</b> verde de 85 a 100 · amarelo de 70 a 84 · vermelho abaixo de 70.</p>
        <p><b>Travas:</b> qualquer componente abaixo de 50 limita ao amarelo; assertividade em 85% ou menos deixa a operação no vermelho direto.</p>
        <p><b>Dado faltando:</b> sem assertividade não há índice. Outros componentes sem dado ficam de fora, os pesos se redistribuem e o índice aparece como parcial.</p>
        <p><b>Sinais:</b> “candidata à sustentação” = 3 meses verdes com assertividade de 95% ou mais. “Volta ao Laboratório” = vermelho no mês, amarelo em 2 meses seguidos ou assertividade abaixo de 95% em 2 meses seguidos. A decisão continua sendo do Analista Sr.</p>
        <p className="text-xs text-slate-500">Pesos e limites são a proposta inicial e serão recalibrados depois de três meses de histórico.</p>
      </div>
    </Modal>
  )
}
