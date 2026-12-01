import { ReactNode, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { todayStr } from '../lib/rules'
import { Chamado, normNome, opcoesUnicas, STATUS_CHAMADO } from '../lib/chamados'
import { btnG, btnP, Field, inp, Modal, Msg } from './ui'
import AnexosChamado from './AnexosChamado'

/** Formulário de chamado (mesmos campos do formulário de abertura). Grava em backlog_chamados — a mesma base da Análise de chamados. */
export type ChamadoForm = Partial<Chamado>
const SN = (v: boolean | null | undefined) => (v === true ? 'Sim' : v === false ? 'Não' : '')
const dias = (a?: string | null, b?: string | null) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) : null)

/** Campo de lista: escolhe uma opção existente ou digita uma nova. */
function Lista({ label, valor, onChange, opcoes, id, desabilitado, obrigatorio, className }: { label: string; valor: string; onChange: (v: string) => void; opcoes: string[]; id: string; desabilitado: boolean; obrigatorio?: boolean; className?: string }) {
  return (
    <Field label={label + (obrigatorio ? ' *' : '')} className={className}>
      <input className={inp} list={id} value={valor} disabled={desabilitado} onChange={(e) => onChange(e.target.value)} placeholder="Selecione ou digite" />
      <datalist id={id}>{opcoes.map((o) => <option key={o} value={o} />)}</datalist>
    </Field>
  )
}

export default function ChamadoFormModal({ init, base, usuarios, podeEditar, onClose, onSaved }: {
  init: ChamadoForm; base: Chamado[]; usuarios: { nome: string }[]; podeEditar: boolean; onClose: () => void; onSaved: () => void
}) {
  const { profile } = useAuth()
  const [f, setF] = useState<ChamadoForm>(init)
  const [id, setId] = useState<string | null>(init.id ?? null)
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const editavel = podeEditar && (init.id ? init.origem === 'app' : true)
  const set = <K extends keyof ChamadoForm>(k: K, v: ChamadoForm[K]) => setF((p) => ({ ...p, [k]: v }))

  const op = useMemo(() => {
    const por = (k: keyof Chamado) => opcoesUnicas(base.map((c) => c[k] as string | null))
    const sub = opcoesUnicas(base.filter((c) => !f.categoria || normNome(c.categoria) === normNome(f.categoria)).map((c) => c.subcategoria))
    return {
      rocco: opcoesUnicas([...base.map((c) => c.responsavel_rocco), ...usuarios.map((u) => u.nome)]),
      tipo: por('tipo'), categoria: por('categoria'), subcategoria: sub.length ? sub : por('subcategoria'), cliente: por('cliente'), site: por('site'),
      modulo: por('sistema_ofensor'), visao: por('visao_impacto'), impacto: por('impacto_uso'), resp: por('responsavel'),
    }
  }, [base, usuarios, f.categoria])

  // sugestões automáticas (o usuário pode trocar): dias da tratativa e "tratado dentro do prazo?"
  useEffect(() => {
    if (!editavel) return
    const d = dias(f.data_inicio, f.data_fim)
    if (d !== null && d >= 0) setF((p) => ({ ...p, dias_tratativa: d }))   // sugestão: dias entre início e fim (pode ser ajustada)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.data_inicio, f.data_fim])
  useEffect(() => {
    if (!editavel || f.prazo || !f.data_fim || !f.sla_gerado) return
    setF((p) => ({ ...p, prazo: (p.data_fim as string) <= (p.sla_gerado as string) ? 'Dentro do prazo' : 'Fora do prazo' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.data_fim, f.sla_gerado])

  async function salvar() {
    setErro(''); setOk('')
    if (!(f.responsavel || '').trim()) return setErro('Informe o responsável pela correção.')
    if (f.expurgado && !(f.justificativa_expurgo || '').trim()) return setErro('Informe a justificativa do expurgo.')
    if (f.data_inicio && f.data_fim && f.data_fim < f.data_inicio) return setErro('A data fim não pode ser anterior à data de início.')
    setBusy(true)
    const p = {
      data_identificacao: f.data_identificacao || '', responsavel_criacao: f.responsavel_criacao || '', responsavel_rocco: f.responsavel_rocco || '', tipo: f.tipo || '',
      categoria: f.categoria || '', subcategoria: f.subcategoria || '', item_sintoma: f.item_sintoma || '', descricao_sinalizacao: f.descricao_sinalizacao || '',
      cliente: f.cliente || '', site: f.site || '', sistema_ofensor: f.sistema_ofensor || '', visao_impacto: f.visao_impacto || '', impacto_uso: f.impacto_uso || '',
      tratativa: f.tratativa || '', data_inicio: f.data_inicio || '', ticket: f.ticket || '', sla_gerado: f.sla_gerado || '', status: f.status || '1 - A iniciar',
      responsavel: f.responsavel || '', data_fim: f.data_fim || '', dias_tratativa: f.dias_tratativa == null ? '' : String(f.dias_tratativa), prazo: f.prazo || '',
      observacao: f.observacao || '', reincidente: f.reincidente == null ? null : f.reincidente, chamado_anterior: f.chamado_anterior || '',
      expurgado: !!f.expurgado, justificativa_expurgo: f.expurgado ? f.justificativa_expurgo || '' : '',
    }
    const r = await supabase.rpc('chamado_salvar', { p_id: id, p })
    setBusy(false)
    if (r.error) return setErro(r.error.message)
    const novo = !id
    setId(r.data as string)
    onSaved()
    if (novo) setOk('Chamado criado. Se quiser, adicione os anexos abaixo; depois feche a janela.')
    else { setOk('Alterações salvas.') }
  }

  const sec = (t: string): ReactNode => <h4 className="sm:col-span-2 mt-2 border-b border-linha pb-1 text-sm font-semibold text-navy">{t}</h4>
  const dis = !editavel
  const titulo = init.id ? `Chamado ${init.id_chamado || ''}` : 'Novo chamado'

  return (
    <Modal title={titulo} onClose={onClose} wide>
      {init.id && init.origem !== 'app' && <Msg kind="aviso">Este chamado veio da planilha importada e só pode ser consultado aqui. Para alterar, atualize a planilha e importe de novo.</Msg>}
      {init.id && init.origem === 'app' && !podeEditar && <Msg kind="aviso">Somente quem criou, o Analista Rocco do chamado, o Analista Sr, o Gerente e o Diretor podem editar.</Msg>}
      {erro && <Msg kind="erro">{erro}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
      <div className="grid gap-3 sm:grid-cols-2">
        {sec('Identificação')}
        <Field label="Data identificação"><input className={inp} type="date" max={todayStr()} value={f.data_identificacao || ''} disabled={dis} onChange={(e) => set('data_identificacao', e.target.value)} /></Field>
        <Field label="Responsável pela criação"><input className={inp} value={f.responsavel_criacao ?? (init.id ? '' : profile?.nome || '')} disabled={dis} onChange={(e) => set('responsavel_criacao', e.target.value)} /></Field>
        <Lista id="ch-rocco" label="Analista Rocco" valor={f.responsavel_rocco || ''} onChange={(v) => set('responsavel_rocco', v)} opcoes={op.rocco} desabilitado={dis} />
        <Lista id="ch-tipo" label="Tipo de chamado" valor={f.tipo || ''} onChange={(v) => set('tipo', v)} opcoes={op.tipo} desabilitado={dis} />
        <Lista id="ch-cat" label="Categoria" valor={f.categoria || ''} onChange={(v) => set('categoria', v)} opcoes={op.categoria} desabilitado={dis} />
        <Lista id="ch-sub" label="Subcategoria" valor={f.subcategoria || ''} onChange={(v) => set('subcategoria', v)} opcoes={op.subcategoria} desabilitado={dis} />

        {sec('Sinalização')}
        <Field label="Tema da sinalização (item sintoma)" className="sm:col-span-2"><textarea className={inp} rows={2} value={f.item_sintoma || ''} disabled={dis} onChange={(e) => set('item_sintoma', e.target.value)} /></Field>
        <Field label="Descrição da sinalização (sintoma)" className="sm:col-span-2"><textarea className={inp} rows={3} value={f.descricao_sinalizacao || ''} disabled={dis} onChange={(e) => set('descricao_sinalizacao', e.target.value)} /></Field>
        <Lista id="ch-cli" label="Clientes afetados" valor={f.cliente || ''} onChange={(v) => set('cliente', v)} opcoes={op.cliente} desabilitado={dis} />
        <Lista id="ch-site" label="Site" valor={f.site || ''} onChange={(v) => set('site', v)} opcoes={op.site} desabilitado={dis} />
        <Lista id="ch-mod" label="Módulo impactado" valor={f.sistema_ofensor || ''} onChange={(v) => set('sistema_ofensor', v)} opcoes={op.modulo} desabilitado={dis} />
        <Lista id="ch-vis" label="Visão - impacto" valor={f.visao_impacto || ''} onChange={(v) => set('visao_impacto', v)} opcoes={op.visao} desabilitado={dis} />
        <Lista id="ch-imp" label="Impacto de uso" valor={f.impacto_uso || ''} onChange={(v) => set('impacto_uso', v)} opcoes={op.impacto} desabilitado={dis} />

        {sec('Tratativa')}
        <Field label="Tratativa realizada" className="sm:col-span-2"><textarea className={inp} rows={3} value={f.tratativa || ''} disabled={dis} onChange={(e) => set('tratativa', e.target.value)} /></Field>
        <Field label="Data início"><input className={inp} type="date" value={f.data_inicio || ''} disabled={dis} onChange={(e) => set('data_inicio', e.target.value)} /></Field>
        <Field label="Ticket"><input className={inp} value={f.ticket || ''} disabled={dis} onChange={(e) => set('ticket', e.target.value)} /></Field>
        <Field label="SLA gerado"><input className={inp} type="date" value={f.sla_gerado || ''} disabled={dis} onChange={(e) => set('sla_gerado', e.target.value)} /></Field>
        <Field label="Status"><select className={inp} value={f.status || '1 - A iniciar'} disabled={dis} onChange={(e) => set('status', e.target.value)}>{STATUS_CHAMADO.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Lista id="ch-resp" label="Responsável pela correção" obrigatorio valor={f.responsavel || ''} onChange={(v) => set('responsavel', v)} opcoes={op.resp} desabilitado={dis} />
        <Field label="Data fim"><input className={inp} type="date" min={f.data_inicio || undefined} value={f.data_fim || ''} disabled={dis} onChange={(e) => set('data_fim', e.target.value)} /></Field>
        <Field label="Dias tratativa"><input className={inp} type="number" min={0} value={f.dias_tratativa ?? ''} disabled={dis} onChange={(e) => set('dias_tratativa', e.target.value === '' ? null : Number(e.target.value))} /></Field>
        <Field label="Tratado dentro do prazo?"><select className={inp} value={f.prazo || ''} disabled={dis} onChange={(e) => set('prazo', e.target.value)}><option value="">—</option><option>Dentro do prazo</option><option>Fora do prazo</option></select></Field>

        {sec('Acompanhamento')}
        <Field label="Observação" className="sm:col-span-2"><textarea className={inp} rows={2} value={f.observacao || ''} disabled={dis} onChange={(e) => set('observacao', e.target.value)} /></Field>
        <Field label="Reincidente?"><select className={inp} value={SN(f.reincidente)} disabled={dis} onChange={(e) => set('reincidente', e.target.value === '' ? null : e.target.value === 'Sim')}><option value="">—</option><option>Sim</option><option>Não</option></select></Field>
        <Field label="Chamado anterior"><input className={inp} value={f.chamado_anterior || ''} placeholder="ex.: 4234" disabled={dis} onChange={(e) => set('chamado_anterior', e.target.value)} /></Field>
        <Field label="Chamado expurgado?"><select className={inp} value={f.expurgado ? 'Sim' : 'Não'} disabled={dis} onChange={(e) => set('expurgado', e.target.value === 'Sim')}><option>Não</option><option>Sim</option></select></Field>
        {f.expurgado && <Field label="Justificativa do expurgo *"><input className={inp} value={f.justificativa_expurgo || ''} disabled={dis} onChange={(e) => set('justificativa_expurgo', e.target.value)} /></Field>}
        {f.expurgado && <p className="sm:col-span-2 text-xs text-amber-700">Chamado expurgado deixa de aparecer na Análise de chamados e na lista de atividades.</p>}

        {id ? <AnexosChamado id={id} podeAnexar={editavel} /> : <p className="sm:col-span-2 text-xs text-slate-500">Os anexos podem ser adicionados logo depois de salvar o chamado.</p>}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className={btnG} onClick={onClose}>Fechar</button>
        {editavel && <button className={btnP} onClick={salvar} disabled={busy}>{busy ? 'Salvando…' : id ? 'Salvar alterações' : 'Criar chamado'}</button>}
      </div>
    </Modal>
  )
}
