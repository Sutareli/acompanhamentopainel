import { FormEvent, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { confirmar } from './Confirm'
import { canAdmin, CRIT_LABEL, Crit, Micro, todayStr } from '../lib/rules'
import { datasAte, Escopo, ESCOPO_INFO, escopoDe, Etapa, ETAPA_INFO, etapaIdx, etapaInfo, unidadesDaEtapa, validarDatasEtapas } from '../lib/funilProjetos'
import { btnG, btnP, Field, inp, Modal, Msg } from './ui'

/** Cadastro e edição de PROJETO guiados pelo funil: etapa atual + data de cada etapa (sem unidades). */
export default function ProjetoForm({ projeto, escopoPadrao, ativos, uid, onClose, onSaved }: {
  projeto?: Micro | null; escopoPadrao?: Escopo; ativos: { id: string; nome: string }[]; uid: string; onClose: () => void; onSaved: (t: string) => void
}) {
  const { profile } = useAuth()
  // excluir: quem criou o projeto ou gestor (mesma regra do banco); vai para a Lixeira por 48 h
  const podeExcluir = !!projeto && (projeto.criado_por === uid || (!!profile && canAdmin(profile.perfil)))
  const hoje = todayStr()
  const [v, setV] = useState({
    demanda: projeto?.demanda || '', resumo: projeto?.resumo || '', criticidade: (projeto?.criticidade || 'media') as Crit,
    responsavel_id: projeto?.responsavel_id || uid, com_quem_id: projeto?.com_quem_id || '', data_target: projeto?.data_target || '',
    observacoes: projeto?.observacoes || '', cancelado: projeto ? projeto.status_geral === 'cancelado' : false,
  })
  const [fase, setFase] = useState<Etapa>(etapaInfo(projeto?.fase).k)
  const [escopo, setEscopo] = useState<Escopo>(projeto ? escopoDe(projeto.escopo) : escopoPadrao || 'time')
  const [datas, setDatas] = useState<Record<string, string | undefined>>(() => ({ ...(projeto?.fases_datas || {}), ...(projeto ? {} : { ideia: hoje }) }))
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const iAtual = etapaIdx(fase)

  function escolherEtapa(k: Etapa) {
    setFase(k)
    setDatas((d) => (d[k] ? d : { ...d, [k]: hoje }))   // a etapa nova já vem com a data de hoje (pode ajustar)
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!v.demanda.trim()) return setErr('Escreva o nome do projeto.')
    if (!v.responsavel_id) return setErr('Escolha o responsável.')
    const erroDatas = validarDatasEtapas(fase, datas, hoje)
    if (erroDatas) return setErr(erroDatas)
    const unidades = v.cancelado ? { a_iniciar: 0, em_andamento: 0, concluido: 0, cancelado: 1 } : { ...unidadesDaEtapa(fase), cancelado: 0 }
    const payload = {
      tipo_projeto: 'macro', escopo, demanda: v.demanda.trim(), resumo: v.resumo.trim() || null, criticidade: v.criticidade,
      responsavel_id: v.responsavel_id, com_quem_id: v.com_quem_id || null, data_target: v.data_target || null, observacoes: v.observacoes.trim() || null,
      quantidade: 1, ...unidades, fase, fases_datas: datasAte(fase, datas),
    }
    setBusy(true); setErr('')
    const r = projeto ? await supabase.from('microdeliveries').update(payload).eq('id', projeto.id).select('id') : await supabase.from('microdeliveries').insert({ ...payload, criado_por: uid }).select('id')
    setBusy(false)
    if (r.error) return setErr(r.error.message)
    if (!r.data?.length) return setErr('Você não tem permissão para alterar este projeto.')
    const mudou = projeto && escopoDe(projeto.escopo) !== escopo
    onSaved((projeto ? 'Projeto atualizado.' : 'Projeto cadastrado.') + (mudou || (!projeto && escopoPadrao && escopo !== escopoPadrao) ? ` Ele agora está em “${ESCOPO_INFO[escopo].titulo}”.` : ''))
  }

  async function excluir() {
    if (!projeto) return
    if (!(await confirmar({ titulo: 'Excluir projeto?', mensagem: <>Excluir <b>“{projeto.demanda}”</b> com o histórico? Ele fica na <b>Lixeira por 48 horas</b> e pode ser restaurado; depois disso some de vez. Para só encerrar sem apagar, marque <b>Projeto cancelado</b>.</>, confirmar: 'Excluir projeto', perigo: true }))) return
    setBusy(true); setErr('')
    const r = await supabase.from('microdeliveries').delete().eq('id', projeto.id).select('id')
    setBusy(false)
    if (r.error) return setErr(r.error.message)
    if (!r.data?.length) return setErr('Só quem criou o projeto ou um gestor pode excluí-lo.')
    onSaved(`“${projeto.demanda}” foi excluído (fica na Lixeira por 48 horas).`)
  }

  return (
    <Modal title={projeto ? 'Editar projeto' : 'Novo projeto'} onClose={onClose} wide>
      <form onSubmit={salvar} className="space-y-5">
        {err && <Msg kind="erro">{err}</Msg>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Projeto *" className="col-span-2 md:col-span-4"><input className={inp} value={v.demanda} maxLength={200} autoFocus={!projeto} onChange={(e) => setV({ ...v, demanda: e.target.value })} placeholder="Ex.: Novo formato notepad" /></Field>
          <Field label="Resumo" className="col-span-2 md:col-span-4"><textarea className={inp + ' min-h-[64px]'} value={v.resumo} onChange={(e) => setV({ ...v, resumo: e.target.value })} /></Field>
          <Field label="Responsável *" className="col-span-2"><select className={inp} value={v.responsavel_id} onChange={(e) => setV({ ...v, responsavel_id: e.target.value })}><option value="">Selecione…</option>{ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Field>
          <Field label="Com quem está agora" className="col-span-2"><select className={inp} value={v.com_quem_id} onChange={(e) => setV({ ...v, com_quem_id: e.target.value })}><option value="">— ninguém / não definido —</option>{ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Field>
          <Field label="Criticidade"><select className={inp} value={v.criticidade} onChange={(e) => setV({ ...v, criticidade: e.target.value as Crit })}>{Object.entries(CRIT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="col-span-2 text-sm">
            <span className="mb-1.5 block text-[13px] font-medium text-slate-600">Data target</span>
            <div className="flex items-center gap-2">
              <input type="date" aria-label="Data target" className={inp + ' max-w-[190px]'} value={v.data_target} onChange={(e) => setV({ ...v, data_target: e.target.value })} />
              {v.data_target ? <button type="button" className={btnG + ' !px-3'} onClick={() => setV({ ...v, data_target: '' })}>Sem data</button> : <span className="text-xs text-slate-500">Sem data prevista (opcional)</span>}
            </div>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-slate-600">Frente do projeto *</span>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Frente do projeto">
            {(['time', 'rocco'] as Escopo[]).map((k) => {
              const sel = escopo === k
              return (
                <button type="button" key={k} role="radio" aria-checked={sel} onClick={() => setEscopo(k)}
                  className={'etapa-chip rounded-lg border px-3 py-2.5 text-left ' + (sel ? 'border-turq bg-turq/[0.06] ring-1 ring-turq' : 'border-[#d9dce5]')}>
                  <span className={'block text-sm font-semibold ' + (sel ? 'text-turq' : 'text-ink')}>{ESCOPO_INFO[k].titulo}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{ESCOPO_INFO[k].ajuda}</span>
                </button>
              )
            })}
          </div>
        </div>

        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold text-ink">Etapa do funil</legend>
          <p className="mb-3 text-xs text-slate-500">Clique na etapa em que o projeto está hoje e confira as datas. As etapas anteriores podem ficar sem data se foram puladas.</p>
          <div className="mb-4 grid grid-cols-4 gap-1 md:grid-cols-8" role="radiogroup" aria-label="Etapa atual">
            {ETAPA_INFO.map((f, j) => {
              const atual = j === iAtual, feita = j < iAtual
              return (
                <button type="button" key={f.k} role="radio" aria-checked={atual} onClick={() => escolherEtapa(f.k)}
                  className="etapa-chip flex min-w-0 flex-col items-center gap-1 rounded-lg border px-0 py-2 text-center"
                  style={atual ? { borderColor: f.cor, background: f.cor + '12', boxShadow: `0 0 0 1px ${f.cor}` } : { borderColor: '#e2e8f0' }}>
                  <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold"
                    style={atual ? { background: f.cor, color: '#fff' } : feita ? { background: f.cor + '26', color: f.cor } : { background: '#f1f5f9', color: '#94a3b8' }}>{feita ? '✓' : j + 1}</span>
                  <span className={'w-full text-[10px] leading-tight tracking-tight ' + (atual ? 'font-medium' : 'text-slate-500')} style={atual ? { color: f.cor } : undefined}>{f.label}</span>
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
            {ETAPA_INFO.slice(0, iAtual + 1).map((f, j) => (
              <label key={f.k} className="text-xs text-slate-600">
                <span className="mb-0.5 flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: f.cor }} />{j + 1}. {f.label}{j === iAtual ? ' *' : ''}</span>
                <input type="date" className={inp + ' !py-1.5'} max={hoje} value={datas[f.k] || ''} onChange={(e) => setDatas({ ...datas, [f.k]: e.target.value || undefined })} />
              </label>
            ))}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={v.cancelado} onChange={(e) => setV({ ...v, cancelado: e.target.checked })} />
            Projeto cancelado (sai do funil e vai para a lista de cancelados)
          </label>
        </fieldset>

        <Field label="Observações"><textarea className={inp + ' min-h-[56px]'} value={v.observacoes} onChange={(e) => setV({ ...v, observacoes: e.target.value })} /></Field>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {podeExcluir && <button type="button" className={btnG + ' mr-auto !border-red-200 !text-red-600 hover:!bg-red-50'} disabled={busy} onClick={excluir}>Excluir projeto</button>}
          <button type="button" className={btnG} onClick={onClose}>Cancelar</button>
          <button className={btnP} disabled={busy}>{busy ? 'Salvando…' : projeto ? 'Salvar alterações' : 'Cadastrar projeto'}</button>
        </div>
      </form>
    </Modal>
  )
}
