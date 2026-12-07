import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useMicros } from '../lib/useMicros'
import { CRIT_COLOR, CRIT_LABEL, download, fmtDate, Micro, toCSV, todayStr } from '../lib/rules'
import { datasAoMover, Etapa, ETAPA_INFO, ETAPAS, etapaIdx, etapaInfo, pctEtapa, unidadesDaEtapa } from '../lib/funilProjetos'
import { diasEntre } from '../lib/backlog'
import { Bar, btnG, btnP, btnSm, Card, Chip, Empty, Field, inp, Kpi, Modal, Msg } from '../components/ui'
import FunilProjeto from '../components/FunilProjeto'
import { Detail, EMPTY, FormModal, Form } from './Microentregas'

const cancelado = (r: Micro) => r.status_geral === 'cancelado'

/** Projetos em funil: Ideia → … → Análise de esforço → Chamado aberto → … → Produção. */
export default function Projetos() {
  const { profile } = useAuth()
  const { rows, profiles, loading, error, reload } = useMicros()
  const [resp, setResp] = useState('')
  const [q, setQ] = useState('')
  const [etapa, setEtapa] = useState<'' | Etapa>('')
  const [verCancelados, setVerCancelados] = useState(false)
  const [form, setForm] = useState<{ id?: string; v: Form } | null>(null)
  const [detail, setDetail] = useState<Micro | null>(null)
  const [mover, setMover] = useState<Micro | null>(null)
  const [msg, setMsg] = useState('')
  const hoje = todayStr()

  const ativos = profiles.filter((p) => p.ativo)
  const projetos = useMemo(() => rows.filter((r) => r.tipo_projeto === 'macro'), [rows])
  const filtrados = projetos.filter((r) => (!resp || r.responsavel_id === resp || r.com_quem_id === resp) && (!q || r.demanda.toLowerCase().includes(q.toLowerCase())))
  const noFunil = filtrados.filter((r) => !cancelado(r))
  const cancelados = filtrados.filter(cancelado)
  const porEtapa = (k: Etapa) => noFunil.filter((r) => etapaIdx(r.fase) === etapaIdx(k)).sort((a, b) => (desde(a) || '9') < (desde(b) || '9') ? -1 : 1)
  const desde = (r: Micro) => r.fases_datas?.[etapaInfo(r.fase).k] || null
  const atrasado = (r: Micro) => r.atrasada && etapaInfo(r.fase).k !== 'producao'
  useEffect(() => { if (detail) setDetail(rows.find((r) => r.id === detail.id) || null) }, [rows]) // eslint-disable-line

  const colunas = etapa ? ETAPA_INFO.filter((f) => f.k === etapa) : ETAPA_INFO
  const editar = (r: Micro) => setForm({ id: r.id, v: { criticidade: r.criticidade, responsavel_id: r.responsavel_id, demanda: r.demanda, resumo: r.resumo || '', data_target: r.data_target, quantidade: r.quantidade, a_iniciar: r.a_iniciar, em_andamento: r.em_andamento, concluido: r.concluido, cancelado: r.cancelado, observacoes: r.observacoes || '', tipo_projeto: 'macro', com_quem_id: r.com_quem_id || '' } })

  function exportCSV() {
    download(`projetos-funil-${hoje}.csv`, toCSV([
      ['Demanda', 'Etapa', 'Responsável', 'Com quem está', 'Criticidade', 'Data Target', 'Atrasado', 'Andamento (%)', ...ETAPA_INFO.map((f) => 'Data · ' + f.label), 'Resumo', 'Observações'],
      ...filtrados.map((r) => [r.demanda, cancelado(r) ? 'Cancelado' : etapaInfo(r.fase).label, r.responsavel_nome, r.com_quem_nome, CRIT_LABEL[r.criticidade], fmtDate(r.data_target), atrasado(r) ? 'Sim' : 'Não', pctEtapa(r.fase), ...ETAPA_INFO.map((f) => fmtDate(r.fases_datas?.[f.k])), r.resumo, r.observacoes]),
    ]))
  }

  if (loading) return <p className="py-10 text-center text-slate-500">Carregando projetos…</p>
  const card = (r: Micro) => {
    const f = etapaInfo(r.fase); const i = etapaIdx(r.fase); const d = desde(r)
    const dias = d ? diasEntre(d, hoje) : null
    return (
      <div key={r.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm" style={{ borderLeft: `4px solid ${f.cor}` }}>
        <button className="block w-full text-left text-sm font-semibold text-ink hover:underline" onClick={() => setDetail(r)}>{r.demanda}</button>
        <div className="mt-0.5 text-xs text-slate-500">{r.responsavel_nome}{r.com_quem_nome ? ` · com ${r.com_quem_nome}` : ''}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <Chip color={CRIT_COLOR[r.criticidade]}>{CRIT_LABEL[r.criticidade]}</Chip>
          <span className={atrasado(r) ? 'font-bold text-red-600' : 'text-slate-500'}>Target {fmtDate(r.data_target)}{atrasado(r) ? ' · atrasado' : ''}</span>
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
          <h1 className="text-xl font-semibold text-ink">Projetos</h1>
          <p className="text-sm text-slate-500">Cada projeto anda pelo funil: Ideia → Priorização → Especificação → Análise de esforço → Chamado aberto → Desenvolvimento → Homologação → Produção.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnG} onClick={exportCSV} disabled={!filtrados.length}>Exportar CSV ({filtrados.length})</button>
          <button className={btnP} onClick={() => setForm({ v: { ...EMPTY, tipo_projeto: 'macro', responsavel_id: profile!.id } })}>+ Novo projeto</button>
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

      {/* Funil: quantos projetos em cada etapa (clique para ver só a etapa) */}
      <Card>
        <div className="mb-2 flex items-center justify-between text-xs text-slate-500"><span className="font-semibold uppercase tracking-wide">Funil</span>{etapa && <button className="underline" onClick={() => setEtapa('')}>Ver todas as etapas</button>}</div>
        <div className="flex flex-col items-center gap-1">
          {ETAPA_INFO.map((f, i) => {
            const n = porEtapa(f.k).length
            const larg = 100 - i * (55 / (ETAPA_INFO.length - 1))
            return (
              <button key={f.k} onClick={() => setEtapa(etapa === f.k ? '' : f.k)} aria-pressed={etapa === f.k}
                className={'flex items-center justify-between rounded-md px-3 py-1.5 text-left text-xs text-white transition hover:opacity-90 ' + (etapa && etapa !== f.k ? 'opacity-40' : '')}
                style={{ width: `${larg}%`, background: f.cor }} title={f.ajuda}>
                <span className="truncate font-semibold">{i + 1}. {f.label}</span><span className="ml-2 rounded-full bg-white/25 px-2 font-bold">{n}</span>
              </button>
            )
          })}
        </div>
      </Card>

      <Card>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <select className={inp} value={resp} onChange={(e) => setResp(e.target.value)}><option value="">Todos os responsáveis</option>{ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
          <input className={inp} placeholder="Pesquisar projeto…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={inp} value={etapa} onChange={(e) => setEtapa(e.target.value as Etapa | '')}><option value="">Todas as etapas</option>{ETAPA_INFO.map((f, i) => <option key={f.k} value={f.k}>{i + 1}. {f.label}</option>)}</select>
        </div>
      </Card>

      {!projetos.length ? <Card><Empty>Nenhum projeto ainda. Use “+ Novo projeto”.</Empty></Card> : (
        <div className="overflow-x-auto pb-2">
          <div className={'grid gap-3 ' + (etapa ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : '')} style={etapa ? undefined : { gridTemplateColumns: `repeat(${colunas.length}, minmax(230px, 1fr))` }}>
            {etapa ? porEtapa(etapa).map(card) : colunas.map((f) => {
              const l = porEtapa(f.k)
              return (
                <div key={f.k} className="min-w-0 rounded-lg bg-slate-50 p-2">
                  <div className="mb-2 flex items-center justify-between rounded-md px-2 py-1.5 text-xs font-semibold text-white" style={{ background: f.cor }} title={f.ajuda}>
                    <span className="truncate">{etapaIdx(f.k) + 1}. {f.label}</span><span className="rounded-full bg-white/25 px-2">{l.length}</span>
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

      {form && <FormModal init={form} ativos={ativos} uid={profile!.id} tipoFixo="macro" onClose={() => setForm(null)} onSaved={(t) => { setForm(null); setMsg(t.replace('Registro', 'Projeto')); reload() }} />}
      {detail && <Detail m={detail} ativos={ativos} onClose={() => setDetail(null)} onChanged={() => reload()} />}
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
