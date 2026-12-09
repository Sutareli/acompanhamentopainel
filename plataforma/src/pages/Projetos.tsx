import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useMicros } from '../lib/useMicros'
import { CRIT_COLOR, CRIT_LABEL, download, fmtDate, Micro, toCSV, todayStr } from '../lib/rules'
import { datasAoMover, Escopo, ESCOPO_INFO, escopoDe, Etapa, ETAPA_INFO, ETAPAS, etapaIdx, etapaInfo, pctEtapa, unidadesDaEtapa } from '../lib/funilProjetos'
import { diasEntre } from '../lib/backlog'
import { Bar, btnG, btnP, btnSm, Card, Chip, Empty, Field, inp, Kpi, Modal, Msg } from '../components/ui'
import FunilProjeto from '../components/FunilProjeto'
import { Detail } from './Microentregas'
import ProjetoForm from '../components/ProjetoForm'

const cancelado = (r: Micro) => r.status_geral === 'cancelado'

/** Projetos em funil: Ideia → … → Análise de esforço → Chamado aberto → … → Produção. */
/** escopo: 'time' (projetos individuais dos analistas) ou 'rocco' (evolução da plataforma). Mesmo funil. */
export default function Projetos({ escopo = 'time' }: { escopo?: Escopo }) {
  const info = ESCOPO_INFO[escopo]
  const { profile } = useAuth()
  const { rows, profiles, loading, error, reload } = useMicros()
  const [resp, setResp] = useState('')
  const [q, setQ] = useState('')
  const [etapa, setEtapa] = useState<'' | Etapa>('')
  const [verCancelados, setVerCancelados] = useState(false)
  const [form, setForm] = useState<{ projeto: Micro | null } | null>(null)
  const [detail, setDetail] = useState<Micro | null>(null)
  const [mover, setMover] = useState<Micro | null>(null)
  const [msg, setMsg] = useState('')
  const hoje = todayStr()

  const ativos = profiles.filter((p) => p.ativo)
  const projetos = useMemo(() => rows.filter((r) => r.tipo_projeto === 'macro' && escopoDe(r.escopo) === escopo), [rows, escopo])
  const filtrados = projetos.filter((r) => (!resp || r.responsavel_id === resp || r.com_quem_id === resp) && (!q || r.demanda.toLowerCase().includes(q.toLowerCase())))
  const noFunil = filtrados.filter((r) => !cancelado(r))
  const cancelados = filtrados.filter(cancelado)
  const porEtapa = (k: Etapa) => noFunil.filter((r) => etapaIdx(r.fase) === etapaIdx(k)).sort((a, b) => (desde(a) || '9') < (desde(b) || '9') ? -1 : 1)
  const desde = (r: Micro) => r.fases_datas?.[etapaInfo(r.fase).k] || null
  const atrasado = (r: Micro) => r.atrasada && etapaInfo(r.fase).k !== 'producao'
  useEffect(() => { if (detail) setDetail(rows.find((r) => r.id === detail.id) || null) }, [rows]) // eslint-disable-line

  const colunas = etapa ? ETAPA_INFO.filter((f) => f.k === etapa) : ETAPA_INFO
  const editar = (r: Micro) => setForm({ projeto: r })

  function exportCSV() {
    download(`${escopo === 'rocco' ? 'projetos-rocco' : 'projetos-time'}-${hoje}.csv`, toCSV([
      ['Demanda', 'Etapa', 'Responsável', 'Com quem está', 'Criticidade', 'Data Target', 'Atrasado', 'Andamento (%)', ...ETAPA_INFO.map((f) => 'Data · ' + f.label), 'Resumo', 'Observações'],
      ...filtrados.map((r) => [r.demanda, cancelado(r) ? 'Cancelado' : etapaInfo(r.fase).label, r.responsavel_nome, r.com_quem_nome, CRIT_LABEL[r.criticidade], fmtDate(r.data_target), atrasado(r) ? 'Sim' : 'Não', pctEtapa(r.fase), ...ETAPA_INFO.map((f) => fmtDate(r.fases_datas?.[f.k])), r.resumo, r.observacoes]),
    ]))
  }

  if (loading) return <p className="py-10 text-center text-slate-500">Carregando projetos…</p>
  const card = (r: Micro) => {
    const f = etapaInfo(r.fase); const i = etapaIdx(r.fase); const d = desde(r)
    const dias = d ? diasEntre(d, hoje) : null
    return (
      <div key={r.id} className="rounded-lg border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <button className="block w-full text-left text-sm font-semibold text-ink hover:underline" onClick={() => setDetail(r)}>{r.demanda}</button>
        <div className="mt-0.5 text-xs text-slate-500">{r.responsavel_nome}{r.com_quem_nome ? ` · com ${r.com_quem_nome}` : ''}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <Chip color={CRIT_COLOR[r.criticidade]}>{CRIT_LABEL[r.criticidade]}</Chip>
          <span className={atrasado(r) ? 'font-bold text-red-600' : 'text-slate-500'}>{r.data_target ? `Target ${fmtDate(r.data_target)}` : 'Sem data target'}{atrasado(r) ? ' · atrasado' : ''}</span>
        </div>
        <div className="mt-2"><FunilProjeto fase={r.fase} datas={r.fases_datas} compacto /></div>
        <div className="mt-2 flex items-center gap-2"><div className="flex-1"><Bar pct={pctEtapa(r.fase)} color={f.cor} /></div><span className="text-[10px] font-semibold text-slate-500">{pctEtapa(r.fase)}%</span></div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">{f.k === 'producao' ? (d ? `em produção desde ${fmtDate(d)}` : 'em produção') : dias != null && dias >= 0 ? (dias === 0 ? 'na etapa desde hoje' : `na etapa há ${dias} dia${dias === 1 ? '' : 's'}`) : ''}</span>
          <span className="flex gap-1">
            <button className={btnG + ' ' + btnSm} onClick={() => editar(r)} title="Editar dados do projeto">Editar</button>
            <button className={(i < ETAPAS.length - 1 ? btnP : btnG) + ' ' + btnSm} onClick={() => setMover(r)} title="Mudar a etapa do funil">{i < ETAPAS.length - 1 ? 'Avançar →' : 'Etapa'}</button>
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-ink">{info.titulo}</h1>
          <p className="text-sm text-slate-500">{info.ajuda} Visão {info.publico}.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnG} onClick={exportCSV} disabled={!filtrados.length}>Exportar CSV ({filtrados.length})</button>
          <button className={btnP} onClick={() => setForm({ projeto: null })}>+ Novo projeto</button>
        </div>
      </div>
      {error && <Msg kind="erro">{error} <button className="underline" onClick={reload}>Tentar novamente</button></Msg>}
      {msg && <Msg kind="ok">{msg}</Msg>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Projetos no funil" value={noFunil.filter((r) => etapaInfo(r.fase).k !== 'producao').length} />
        <Kpi label="Em desenvolvimento ou homologação" value={noFunil.filter((r) => ['desenvolvimento', 'homologacao'].includes(etapaInfo(r.fase).k)).length} color="#3b399c" />
        <Kpi label="Em produção" value={porEtapa('producao').length} color="#2f7a4d" />
        <Kpi label="Atrasados" value={noFunil.filter(atrasado).length} color="#dc2626" />
      </div>

      <FunilResumo contagem={ETAPA_INFO.map((f) => porEtapa(f.k).length)} atrasados={ETAPA_INFO.map((f) => porEtapa(f.k).filter(atrasado).length)} etapa={etapa} onEtapa={setEtapa} />

      <Card>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <select className={inp} value={resp} onChange={(e) => setResp(e.target.value)}><option value="">Todos os responsáveis</option>{ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
          <input className={inp} placeholder="Pesquisar projeto…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={inp} value={etapa} onChange={(e) => setEtapa(e.target.value as Etapa | '')}><option value="">Todas as etapas</option>{ETAPA_INFO.map((f, i) => <option key={f.k} value={f.k}>{i + 1}. {f.label}</option>)}</select>
        </div>
      </Card>

      {!projetos.length ? <Card><Empty>Nenhum projeto {escopo === 'rocco' ? 'do Rocco' : 'do time'} ainda. Use “+ Novo projeto”.</Empty></Card> : (
        <div className="overflow-x-auto pb-2">
          <div className={'grid gap-3 ' + (etapa ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : '')} style={etapa ? undefined : { gridTemplateColumns: `repeat(${colunas.length}, minmax(230px, 1fr))` }}>
            {etapa ? porEtapa(etapa).map(card) : colunas.map((f) => {
              const l = porEtapa(f.k)
              return (
                <div key={f.k} className="min-w-0 rounded-xl bg-slate-100/70 p-2">
                  <div className="mb-2 flex items-center justify-between gap-2 px-1.5 py-1 text-xs" title={f.ajuda}>
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: f.cor }} /><span className="truncate">{f.label}</span></span>
                    <span className="rounded-full bg-white px-2 py-0.5 font-semibold tabular-nums text-slate-500 ring-1 ring-slate-200">{l.length}</span>
                  </div>
                  <div className="space-y-2">{l.length ? l.map(card) : <p className="px-2 py-4 text-center text-xs text-slate-400">Nenhum projeto</p>}</div>
                </div>
              )
            })}
            {etapa && !porEtapa(etapa).length && <Empty>Nenhum projeto nesta etapa.</Empty>}
          </div>
        </div>
      )}

      {cancelados.length > 0 && (
        <Card>
          <button className="text-sm font-semibold text-slate-600" onClick={() => setVerCancelados((v) => !v)} aria-expanded={verCancelados}>{verCancelados ? '▾' : '▸'} Cancelados ({cancelados.length})</button>
          {verCancelados && <ul className="mt-2 space-y-1 text-sm">{cancelados.map((r) => <li key={r.id}><button className="hover:underline" onClick={() => setDetail(r)}>{r.demanda}</button> <span className="text-xs text-slate-500">· {r.responsavel_nome} · parou em {etapaInfo(r.fase).label}</span></li>)}</ul>}
        </Card>
      )}

      {form && <ProjetoForm projeto={form.projeto} escopoPadrao={escopo} ativos={ativos} uid={profile!.id} onClose={() => setForm(null)} onSaved={(t) => { setForm(null); setMsg(t); reload() }} />}
      {detail && <Detail m={detail} ativos={ativos} onClose={() => setDetail(null)} onChanged={() => reload()} onEditarProjeto={() => { setForm({ projeto: detail }); setDetail(null) }} />}
      {mover && <MoverEtapa r={mover} onClose={() => setMover(null)} onSalvo={(t) => { setMover(null); setMsg(t); reload() }} />}
    </div>
  )
}

/** Muda a etapa do projeto (próxima por padrão; também permite voltar ou pular), registrando a data. */
function MoverEtapa({ r, onClose, onSalvo }: { r: Micro; onClose: () => void; onSalvo: (t: string) => void }) {
  const hoje = todayStr()
  const i = etapaIdx(r.fase)
  const [para, setPara] = useState<Etapa>(ETAPAS[Math.min(i + 1, ETAPAS.length - 1)])
  const [data, setData] = useState(hoje)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const j = etapaIdx(para)
  const anterior = ETAPAS.slice(0, j).map((k) => r.fases_datas?.[k]).filter(Boolean).sort().pop() || null

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (j === i) return setErr('Escolha uma etapa diferente da atual.')
    if (!data) return setErr('Informe a data.')
    if (data > hoje) return setErr('A data não pode ser futura.')
    if (j > i && anterior && data < anterior) return setErr(`A data não pode ser anterior à etapa anterior (${fmtDate(anterior)}).`)
    const p: Record<string, unknown> = { fase: para, fases_datas: datasAoMover(r.fases_datas, para, data) }
    if (r.quantidade === 1 && r.cancelado === 0) Object.assign(p, unidadesDaEtapa(para))   // o status acompanha o funil
    setBusy(true); setErr('')
    const x = await supabase.from('microdeliveries').update(p).eq('id', r.id).select('id')
    setBusy(false)
    if (x.error) return setErr(x.error.message)
    if (!x.data?.length) return setErr('Você não tem permissão para alterar este projeto.')
    onSalvo(`“${r.demanda}” foi para ${etapaInfo(para).label}.`)
  }
  return (
    <Modal title="Mudar etapa do projeto" onClose={onClose}>
      <form onSubmit={salvar} className="space-y-3">
        {err && <Msg kind="erro">{err}</Msg>}
        <p className="text-sm text-slate-600"><b>{r.demanda}</b><br /><span className="text-xs text-slate-500">Hoje em: {i + 1}. {etapaInfo(r.fase).label}</span></p>
        <Field label="Ir para a etapa">
          <select className={inp} value={para} onChange={(e) => setPara(e.target.value as Etapa)}>
            {ETAPA_INFO.map((f, k) => <option key={f.k} value={f.k} disabled={k === i}>{k + 1}. {f.label}{k === i ? ' (atual)' : k < i ? ' (voltar)' : ''}</option>)}
          </select>
        </Field>
        <p className="text-xs text-slate-500">{etapaInfo(para).ajuda}{j < i ? ' Ao voltar, as datas das etapas seguintes são apagadas.' : ''}</p>
        <Field label="Data em que entrou na etapa"><input className={inp} type="date" value={data} max={hoje} min={j > i ? anterior || undefined : undefined} onChange={(e) => setData(e.target.value)} /></Field>
        {para === 'producao' && r.quantidade === 1 && <p className="text-xs text-slate-500">O projeto passa a Concluído (100%).</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnG} onClick={onClose}>Cancelar</button>
          <button className={btnP} disabled={busy}>{busy ? 'Salvando…' : 'Confirmar'}</button>
        </div>
      </form>
    </Modal>
  )
}

/** Resumo do funil: uma coluna por etapa com a quantidade e uma barra proporcional; clicar filtra a etapa. */
export function FunilResumo({ contagem, atrasados, etapa, onEtapa }: { contagem: number[]; atrasados: number[]; etapa: '' | Etapa; onEtapa: (e: '' | Etapa) => void }) {
  const max = Math.max(1, ...contagem)
  const ativos = contagem.slice(0, -1).reduce((a, b) => a + b, 0)
  return (
    <Card className="!p-0 overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-1 pt-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">Funil de projetos</h2>
          <p className="text-xs text-slate-500">{ativos} em andamento no funil · {contagem[contagem.length - 1]} em produção{etapa ? '' : ' · clique numa etapa para filtrar'}</p>
        </div>
        {etapa && <button className="text-xs font-medium text-turq hover:underline" onClick={() => onEtapa('')}>Mostrar todas as etapas</button>}
      </div>
      <div className="overflow-x-auto px-3 pb-3 pt-2">
        <ol className="grid min-w-[780px] grid-cols-8 gap-x-2">
          {ETAPA_INFO.map((f, i) => {
            const n = contagem[i]; const sel = etapa === f.k; const apagada = !!etapa && !sel
            return (
              <li key={f.k} className="relative">
                {i > 0 && <span aria-hidden className="pointer-events-none absolute -left-[9px] top-[30px] z-10 text-slate-300"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M3 1.5 6.5 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>}
                <button type="button" onClick={() => onEtapa(sel ? '' : f.k)} aria-pressed={sel} title={f.ajuda}
                  className={'funil-etapa flex h-full w-full flex-col rounded-lg px-3 py-2.5 text-left ' + (apagada ? 'opacity-45' : '')}
                  style={sel ? { background: f.cor + '10', boxShadow: `inset 0 0 0 1px ${f.cor}55` } : undefined}>
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400"><span className="h-1.5 w-1.5 rounded-full" style={{ background: f.cor }} />{String(i + 1).padStart(2, '0')}</span>
                  <span className={'mt-1 text-2xl font-semibold leading-none tabular-nums ' + (n ? 'text-ink' : 'text-slate-300')}>{n}</span>
                  <span className="mt-1 truncate text-xs text-slate-600">{f.label}</span>
                  <span className="mt-2.5 block h-1 w-full overflow-hidden rounded-full bg-slate-100">
                    <span className="funil-barra block h-full w-full rounded-full" style={{ background: f.cor, transform: `scaleX(${n / max})` }} />
                  </span>
                  <span className={'mt-1.5 h-3.5 text-[10px] font-medium ' + (atrasados[i] ? 'text-red-600' : 'text-transparent')}>{atrasados[i] ? `${atrasados[i]} atrasado${atrasados[i] > 1 ? 's' : ''}` : '·'}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </Card>
  )
}
