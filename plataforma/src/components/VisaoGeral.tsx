import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { canAdmin, CRIT_COLOR, CRIT_LABEL, download, fmtDate, fmtDateTime, Micro, STATUS_COLOR, STATUS_LABEL, StatusGeral, toCSV } from '../lib/rules'
import { diaFim, semAcento } from '../lib/listaUnica'
import type { Prof } from '../lib/useMicros'
import { Detail, Form, FormModal } from '../pages/Microentregas'
import { confirmar } from './Confirm'
import { btnG, btnSm, Card, Chip, Empty, Field, inp, Msg } from './ui'

type Situacao = '' | StatusGeral | 'atrasada'
const CARTOES: [Situacao, string, string][] = [['', 'Total', '#9aa1b5'], ['a_iniciar', 'A iniciar', '#64748b'], ['em_andamento', 'Em andamento', '#2563eb'], ['concluido', 'Concluídas', '#16a34a'], ['concluido_parcial', 'Concl. c/ cancelamentos', '#0d9488'], ['cancelado', 'Canceladas', '#f87171'], ['atrasada', 'Atrasadas', '#dc2626']]
const VAZIO = { resp: '', tipo: 'e', crit: '', mes: '', de: '', ate: '', q: '' }
const LIMITE = 200

/** Visão geral do To do unificado: o que era a tela Atividades (cartões por status, filtros e CSV), lendo os mesmos registros da lista. */
export default function VisaoGeral({ eu, hoje, micros, perfis, todos, recarregar }: { eu: Prof; hoje: string; micros: Micro[]; perfis: Prof[]; todos: boolean; recarregar: () => Promise<void> }) {
  const [f, setF] = useState(VAZIO)
  const [sit, setSit] = useState<Situacao>('')
  const [detalhe, setDetalhe] = useState(''); const [editar, setEditar] = useState<{ id: string; v: Form } | null>(null)
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const meses = useMemo(() => [...new Set(micros.map((m) => (m.data_target || '').slice(0, 7)).filter(Boolean))].sort().reverse(), [micros])
  const responsaveis = useMemo(() => { const ids = new Set(micros.map((m) => m.responsavel_id)); return perfis.filter((p) => ids.has(p.id)) }, [micros, perfis])
  const base = useMemo(() => {
    const q = semAcento(f.q.trim())
    return micros.filter((m) => (!f.resp || m.responsavel_id === f.resp) && (!f.tipo || !m.rotina === (f.tipo === 'e')) && (!f.crit || m.criticidade === f.crit) && (!f.mes || (m.data_target || '').startsWith(f.mes))
      && (!f.de || (m.data_target || '') >= f.de) && (!f.ate || (!!m.data_target && m.data_target <= f.ate)) && (!q || semAcento(m.demanda + ' ' + (m.resumo || '') + ' ' + (m.observacoes || '')).includes(q)))
  }, [micros, f])
  const tem = (m: Micro, s: Situacao) => !s || (s === 'atrasada' ? m.atrasada : m.status_geral === s)
  const lista = useMemo(() => base.filter((m) => tem(m, sit)).sort((a, b) => (b.data_target || '').localeCompare(a.data_target || '') || b.criado_em.localeCompare(a.criado_em)), [base, sit])
  const mDetalhe = detalhe ? micros.find((m) => m.id === detalhe) : undefined

  function exportar() {
    download(`atividades-${hoje}.csv`, toCSV([
      ['Tarefa', 'Responsável', 'Conta como entrega', 'Prazo', 'Prioridade', 'Andamento', 'Atrasada', 'Quantidade', 'A iniciar', 'Em andamento', 'Feitas', 'Canceladas', 'Encerrada em', 'Resumo', 'Observação', 'Criada em'],
      ...lista.map((m) => [m.demanda, m.responsavel_nome, m.rotina ? 'Não' : 'Sim', fmtDate(m.data_target), CRIT_LABEL[m.criticidade], STATUS_LABEL[m.status_geral], m.atrasada ? 'Sim' : 'Não', m.quantidade, m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, diaFim(m) ? fmtDate(diaFim(m)) : '', m.resumo, m.observacoes, fmtDateTime(m.criado_em)]),
    ]))
  }
  async function excluir(m: Micro) {
    setErr(''); setMsg('')
    if (!(await confirmar({ titulo: 'Excluir tarefa?', mensagem: <>Excluir <b>“{m.demanda}”</b>? Fica na <b>Lixeira por 48 horas</b>. Para encerrar sem apagar, marque como cancelada.</>, confirmar: 'Excluir', perigo: true }))) return
    const r = await supabase.from('microdeliveries').delete().eq('id', m.id).select('id')
    if (r.error || !r.data?.length) return setErr(r.error?.message || 'Só quem criou a tarefa ou o gestor pode excluir.')
    setMsg('Tarefa excluída.'); recarregar()
  }
  const abrirEdicao = (m: Micro) => setEditar({ id: m.id, v: { criticidade: m.criticidade, responsavel_id: m.responsavel_id, demanda: m.demanda, resumo: m.resumo || '', data_target: m.data_target || '', quantidade: m.quantidade, a_iniciar: m.a_iniciar, em_andamento: m.em_andamento, concluido: m.concluido, cancelado: m.cancelado, observacoes: m.observacoes || '', tipo_projeto: 'micro', com_quem_id: '' } })
  const muda = (k: keyof typeof VAZIO) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  return (
    <div className="space-y-4">
      {err && <Msg kind="erro">{err}</Msg>}{msg && <Msg kind="ok">{msg}</Msg>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-7">
        {CARTOES.map(([k, l, c]) => { const n = base.filter((m) => tem(m, k)).length; return (
          <button key={k || 'total'} type="button" aria-pressed={sit === k} onClick={() => setSit(sit === k ? '' : k)}
            className={'rounded-xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#c8ccd8] ' + (sit === k ? 'border-turq ring-2 ring-turq/20' : 'border-[#e4e7ee]')}>
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><i className="h-2 w-2 flex-none rounded-full" style={{ background: c }} />{l}</span>
            <b className={'mt-2 block text-[26px] font-semibold leading-none tabular-nums ' + (k === 'atrasada' && n ? 'text-red-600' : 'text-ink')}>{n}</b>
          </button>) })}
      </div>
      <Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {todos && <Field label="Responsável"><select className={inp} value={f.resp} onChange={muda('resp')}><option value="">Todos</option>{responsaveis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Field>}
          <Field label="Tipo"><select className={inp} value={f.tipo} onChange={muda('tipo')}><option value="e">Entregas</option><option value="r">Não contam como entrega</option><option value="">Tudo</option></select></Field>
          <Field label="Prioridade"><select className={inp} value={f.crit} onChange={muda('crit')}><option value="">Todas</option>{Object.entries(CRIT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Mês do prazo"><select className={inp} value={f.mes} onChange={muda('mes')}><option value="">Todos</option>{meses.map((m) => <option key={m} value={m}>{m.slice(5)}/{m.slice(0, 4)}</option>)}</select></Field>
          <Field label="Prazo de"><input type="date" className={inp} value={f.de} onChange={muda('de')} /></Field>
          <Field label="Prazo até"><input type="date" className={inp} value={f.ate} onChange={muda('ate')} /></Field>
          <Field label="Buscar" className="col-span-2 md:col-span-1"><input type="search" className={inp} value={f.q} onChange={muda('q')} /></Field>
        </div>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
        <span>{lista.length} {lista.length === 1 ? 'registro' : 'registros'}{sit ? ' em ' + CARTOES.find((c) => c[0] === sit)![1].toLowerCase() : ''}</span>
        <span className="flex items-center gap-3"><button className="underline hover:text-ink" onClick={() => { setF(VAZIO); setSit('') }}>Limpar filtros</button><button className={btnG} disabled={!lista.length} onClick={exportar}>Exportar CSV ({lista.length})</button></span>
      </div>
      <Card className="!p-0">
        {lista.length === 0 ? <div className="p-5"><Empty>Nenhum registro com esses filtros.</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr>{['Tarefa', ...(todos ? ['Responsável'] : []), 'Prazo', 'Prioridade', 'Andamento', 'Feitas', ''].map((h, i) => <th key={i} className="px-4 py-2.5">{h}</th>)}</tr></thead>
              <tbody>{lista.slice(0, LIMITE).map((m) => (
                <tr key={m.id} className="border-t border-slate-100 align-top hover:bg-slate-50">
                  <td className="max-w-md px-4 py-2.5"><button className="break-words text-left font-medium text-ink underline-offset-2 hover:underline" onClick={() => setDetalhe(m.id)}>{m.demanda}</button></td>
                  {todos && <td className="px-4 py-2.5">{m.responsavel_nome}</td>}
                  <td className={'whitespace-nowrap px-4 py-2.5 ' + (m.atrasada ? 'font-semibold text-red-600' : '')}>{fmtDate(m.data_target)}{m.atrasada && <span className="block text-xs">atrasada</span>}</td>
                  <td className="px-4 py-2.5"><Chip color={CRIT_COLOR[m.criticidade]}>{CRIT_LABEL[m.criticidade]}</Chip></td>
                  <td className="px-4 py-2.5"><Chip color={STATUS_COLOR[m.status_geral]}>{STATUS_LABEL[m.status_geral]}</Chip></td>
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{m.concluido} de {m.quantidade}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right"><button className={btnG + ' ' + btnSm} onClick={() => abrirEdicao(m)}>Editar</button>{(m.criado_por === eu.id || canAdmin(eu.perfil)) && <> <button className={btnG + ' ' + btnSm + ' !text-red-600'} onClick={() => excluir(m)}>Excluir</button></>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
        {lista.length > LIMITE && <p className="border-t border-slate-100 p-3 text-center text-xs text-slate-500">Mostrando {LIMITE} de {lista.length}. Use os filtros para chegar às demais; o CSV traz todas.</p>}
      </Card>
      {mDetalhe && <Detail m={mDetalhe} ativos={perfis} onClose={() => setDetalhe('')} onChanged={recarregar} />}
      {editar && <FormModal init={editar} ativos={perfis.filter((p) => p.ativo && (todos || p.id === eu.id))} uid={eu.id} tipoFixo="micro" onClose={() => setEditar(null)} onSaved={(t) => { setEditar(null); setMsg(t); recarregar() }} />}
    </div>
  )
}
