import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { estaSomenteLeitura } from '../lib/somenteLeitura'
import { useAuth } from '../auth/AuthContext'
import { addDays, canAdmin, canViewAll, Crit, CRIT_LABEL, fmtDate, hhmm, Micro, STATUS_LABEL, StatusGeral, todayStr } from '../lib/rules'
import { ensureDay } from '../lib/journal'
import { Prof, useMicros } from '../lib/useMicros'
import {
  Aba, atrasado, comFeitas, comQuantidade, concluir, DIAS_SEMANA, diasTexto, ehEntrega, fechado, Item, montarItens, naAba, ordenar, paraStatus, parecida, quando, resumoDia, semAcento, TarefaDia, Unidades,
} from '../lib/listaUnica'
import { btnG, btnP, btnSm, Card, Empty, Field, inp, Kpi, Msg } from '../components/ui'
import MencoesCard from '../components/MencoesCard'
import CaixaIdeias from '../components/CaixaIdeias'
import VisaoGeral from '../components/VisaoGeral'
import { Detail } from './Microentregas'

type Tela = 'lista' | 'equipe' | 'geral'
interface Recorrente { id: string; descricao: string; dias: number[] }
interface Futura { id: string; descricao: string; data_alvo: string }
type Resposta = { error: { message: string } | null }
const COLUNAS_TAREFA = 'id,block_id,descricao,ordem,concluida,concluida_em,fixa_id,pontual,recorrente_id,micro_id'
const unidades = (m: Micro): Unidades => ({ quantidade: m.quantidade, a_iniciar: m.a_iniciar, em_andamento: m.em_andamento, concluido: m.concluido, cancelado: m.cancelado })
const limpar = (s: string) => s.replace(/\s+/g, ' ').trim()
const erroDe = (r: Resposta) => { if (r.error) throw new Error(r.error.message) }

/** To do e Atividades em uma lista só: a entrega é um registro de Atividades (microdeliveries) e a linha do dia aponta para ele. Ver migração 066. */
export default function TodoUnificado({ onNavigate, telaInicial = 'lista' }: { onNavigate?: (p: string) => void; telaInicial?: Tela }) {
  const { profile } = useAuth()
  const eu = profile!
  const hoje = todayStr()
  const verEquipe = canViewAll(eu.perfil) || (eu.perfil === 'analista' && !!eu.lidera_guardioes)
  const [tela, setTela] = useState<Tela>(telaInicial)
  useEffect(() => { setTela(telaInicial) }, [telaInicial])
  const micros = useMicros()
  // No modo "Ver como" o banco responde com a visão do gestor: o recorte da pessoa é refeito aqui.
  const visiveis = useMemo(() => {
    const guardioes = new Set(micros.profiles.filter((p) => p.perfil === 'guardiao').map((p) => p.id))
    return micros.rows.filter((m) => m.tipo_projeto === 'micro' && (m.responsavel_id === eu.id || canViewAll(eu.perfil) || (verEquipe && guardioes.has(m.responsavel_id))))
  }, [micros.rows, micros.profiles, eu, verEquipe])

  if (micros.loading) return <p className="py-10 text-center text-slate-500">Carregando sua lista…</p>
  const telas: [Tela, string][] = [['lista', 'Lista'], ...(verEquipe ? [['equipe', 'Equipe'] as [Tela, string]] : []), ['geral', 'Visão geral']]
  return (
    <div className="space-y-4">
      {micros.error && <Msg kind="erro">{micros.error} <button className="underline" onClick={micros.reload}>Tentar novamente</button></Msg>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">To do</h1>
          <p className="text-sm text-slate-500">{new Date(hoje + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</p>
        </div>
        <Alternar rotulo="Tela" opcoes={telas} valor={tela} onMudar={(t) => setTela(t)} />
      </div>
      {tela === 'lista' && <Lista eu={eu} hoje={hoje} micros={visiveis} perfis={micros.profiles} recarregar={micros.reload} onNavigate={onNavigate} />}
      {tela === 'equipe' && verEquipe && <Equipe eu={eu} hoje={hoje} micros={visiveis} perfis={micros.profiles} recarregar={micros.reload} />}
      {tela === 'geral' && <VisaoGeral eu={eu} hoje={hoje} micros={visiveis} perfis={micros.profiles} todos={verEquipe} recarregar={micros.reload} />}
    </div>
  )
}

function Alternar<T extends string>({ rotulo, opcoes, valor, onMudar }: { rotulo: string; opcoes: [T, string, number?][]; valor: T; onMudar: (v: T) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-1" role="group" aria-label={rotulo}>
      {opcoes.map(([k, l, n]) => (
        <button key={k} type="button" aria-pressed={valor === k} onClick={() => onMudar(k)} className={'whitespace-nowrap rounded-md px-3 py-1.5 text-sm ' + (valor === k ? 'bg-white font-semibold text-ink shadow-sm' : 'text-slate-500 hover:text-ink')}>
          {l}{n !== undefined && <span className="ml-1.5 text-xs tabular-nums text-slate-400">{n}</span>}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------ Lista da pessoa ------------------------------------------------ */
function Lista({ eu, hoje, micros, perfis, recarregar, onNavigate }: { eu: Prof; hoje: string; micros: Micro[]; perfis: Prof[]; recarregar: () => Promise<void>; onNavigate?: (p: string) => void }) {
  const [tarefas, setTarefas] = useState<TarefaDia[]>([])
  const [recorrentes, setRecorrentes] = useState<Recorrente[]>([])
  const [futuras, setFuturas] = useState<Futura[]>([])
  const [carregou, setCarregou] = useState(false)
  const [err, setErr] = useState('')
  const [aba, setAba] = useState<Aba>('hoje')
  const [tipo, setTipo] = useState<'' | 'e' | 'r'>('')
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState('')
  const [detalhe, setDetalhe] = useState('')
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => Promise<void> } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const relogio = useRef<ReturnType<typeof setTimeout>>()

  const lerDia = useCallback(async () => {
    const [d, rc, fu] = await Promise.all([
      supabase.from('daily_records').select(`id,daily_blocks(daily_tasks(${COLUNAS_TAREFA}))`).eq('user_id', eu.id).eq('data', hoje).maybeSingle(),
      supabase.from('atividades_recorrentes').select('id,descricao,dias').eq('user_id', eu.id).order('criado_em'),
      supabase.from('atividades_futuras').select('id,descricao,data_alvo').eq('user_id', eu.id).is('incorporada_em', null).order('data_alvo'),
    ])
    erroDe(d); erroDe(rc); erroDe(fu)
    setTarefas(((d.data?.daily_blocks || []) as { daily_tasks: TarefaDia[] }[]).flatMap((b) => b.daily_tasks))
    setRecorrentes(rc.data as Recorrente[]); setFuturas(fu.data as Futura[])
  }, [eu.id, hoje])

  /** Abre o dia (se preciso) e traz para ele o que é de hoje: agendadas, fixas do gestor, repetidas e entregas pendentes. */
  const abrirDia = useCallback(async () => {
    try {
      if (!estaSomenteLeitura()) {
        await ensureDay(eu.id, hoje)
        for (const f of ['futuras_incorporar', 'fixas_incorporar', 'recorrentes_incorporar', 'unificado_incorporar']) erroDe(await supabase.rpc(f, { p_data: hoje }))
      }
      await lerDia(); setErr('')
    } catch (e: any) { setErr(e.message || 'Não foi possível carregar o dia.') }
    setCarregou(true)
  }, [eu.id, hoje, lerDia])

  useEffect(() => { abrirDia() }, [abrirDia])
  useEffect(() => { if (carregou) lerDia().catch(() => { /* a próxima leitura corrige */ }) }, [micros]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = () => { abrirDia(); recarregar() }
    window.addEventListener('focus', f)
    return () => window.removeEventListener('focus', f)
  }, [abrirDia, recarregar])
  useEffect(() => () => clearTimeout(relogio.current), [])

  const meus = useMemo(() => micros.filter((m) => m.responsavel_id === eu.id), [micros, eu.id])
  const itens = useMemo(() => montarItens(meus, tarefas, hoje), [meus, tarefas, hoje])
  const resumo = resumoDia(itens, hoje)

  /** Grava, recarrega e mostra o aviso com "Desfazer". */
  async function agir(fn: () => Promise<void>, texto?: string, desfazer?: () => Promise<void>): Promise<boolean> {
    if (ocupado) return false
    setOcupado(true); clearTimeout(relogio.current); setAviso(null); setErr('')
    let certo = true
    try { await fn() } catch (e: any) { certo = false; setErr(e.message || 'Não foi possível salvar.') }
    await Promise.all([recarregar(), lerDia().catch(() => undefined)])
    setOcupado(false)
    if (certo && texto) { setAviso({ texto, desfazer }); relogio.current = setTimeout(() => setAviso(null), 8000) }
    return certo
  }
  const gravarMicro = async (id: string, v: Partial<Micro>) => {
    const r = await supabase.from('microdeliveries').update(v).eq('id', id).select('id')
    erroDe(r); if (!r.data?.length) throw new Error('Você não tem permissão para alterar esta tarefa.')
  }
  const gravarTarefa = async (id: string, v: Partial<TarefaDia>) => erroDe(await supabase.from('daily_tasks').update(v).eq('id', id))
  const voltarMicro = (m: Micro) => () => gravarMicro(m.id, { demanda: m.demanda, data_target: m.data_target, criticidade: m.criticidade, observacoes: m.observacoes, rotina: !!m.rotina, concluido_em: m.concluido_em ?? null, ...unidades(m) })

  function mudarMicro(m: Micro, v: Partial<Micro>, texto = 'Alteração salva.') { return agir(() => gravarMicro(m.id, v), texto, voltarMicro(m)) }
  function marcar(i: Item) {
    const f = fechado(i)
    if (i.micro) return mudarMicro(i.micro, f ? paraStatus(i.micro, 'a_iniciar')! : concluir(i.micro), f ? 'Tarefa reaberta.' : 'Tarefa concluída.')
    const t = i.tarefa!
    return agir(() => gravarTarefa(t.id, { concluida: !f }), f ? 'Tarefa reaberta.' : 'Tarefa concluída.', () => gravarTarefa(t.id, { concluida: f }))
  }
  async function novaEntrega(texto: string, prazo: string, pri: Crit = 'media', feita = false) {
    const r = await supabase.from('microdeliveries').insert({
      tipo_projeto: 'micro', criticidade: pri, responsavel_id: eu.id, criado_por: eu.id, demanda: texto, data_target: prazo, quantidade: 1, a_iniciar: feita ? 0 : 1, concluido: feita ? 1 : 0,
      ...(feita ? { concluido_em: prazo === hoje ? new Date().toISOString() : prazo + 'T12:00:00-03:00' } : {}),
    }).select('id').single()
    erroDe(r); return r.data!.id as string
  }
  const apagarMicro = async (id: string) => {
    const r = await supabase.from('microdeliveries').delete().eq('id', id).select('id')
    erroDe(r); if (!r.data?.length) throw new Error('Só quem criou a tarefa ou o gestor pode excluir. Se não vai fazer, marque como cancelada.')
  }
  function excluir(i: Item) {
    if (i.micro) {
      const id = i.micro.id
      return agir(() => apagarMicro(id), 'Tarefa excluída. Fica 48 horas na Lixeira.', async () => {
        const l = await supabase.from('lixeira').select('id').eq('registro_id', id).is('restaurado_em', null).order('excluido_em', { ascending: false }).limit(1)
        erroDe(l); if (!l.data?.length) throw new Error('Não foi possível desfazer. Procure o item na Lixeira.')
        erroDe(await supabase.rpc('lixeira_restaurar', { p_id: l.data[0].id }))
      })
    }
    const { id: _id, concluida_em: _em, micro_id: _m, ...t } = i.tarefa!
    return agir(async () => erroDe(await supabase.from('daily_tasks').delete().eq('id', _id)), 'Tarefa excluída.', async () => erroDe(await supabase.from('daily_tasks').insert({ ...t, concluida_em: _em, user_id: eu.id })))
  }

  if (!carregou) return <p className="py-10 text-center text-slate-500">Carregando sua lista…</p>
  const termo = semAcento(busca.trim())
  const daAba = itens.filter((i) => naAba(i, aba, hoje) && (!tipo || ehEntrega(i) === (tipo === 'e')) && (!termo || semAcento(i.texto + ' ' + (i.micro?.observacoes || '')).includes(termo))).sort(ordenar(hoje))
  const LIMITE = 100
  const visiveis = daAba.slice(0, LIMITE)
  const conta = (a: Aba) => itens.filter((i) => naAba(i, a, hoje)).length + (a === 'prox' ? futuras.length : 0)
  const mDetalhe = detalhe ? meus.find((m) => m.id === detalhe) : undefined

  return (
    <div className="space-y-4">
      {err && <Msg kind="erro">{err} <button className="underline" onClick={abrirDia}>Tentar novamente</button></Msg>}
      <MencoesCard onNavigate={onNavigate} />
      <CaixaIdeias uid={eu.id} blocos={[]} onMudou={() => { recarregar(); lerDia().catch(() => undefined) }} onMandar={async (texto, data) => { try { await novaEntrega(limpar(texto), data); return null } catch (e: any) { return e.message } }} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Do dia feito" value={resumo.pct + '%'} pct={resumo.pct} color="#4f46b5" />
        <Kpi label="Pendentes" value={resumo.pendentes} color="#f59e0b" sub="para hoje" />
        <Kpi label="Atrasadas" value={resumo.atrasadas} color={resumo.atrasadas ? '#dc2626' : '#64748b'} sub="prazo já passou" />
        <Kpi label="Entregas no mês" value={resumo.entregasMes} color="#16a34a" sub="concluídas" />
      </div>
      <Nova hoje={hoje} itens={itens} onMarcar={marcar} ocupado={ocupado}
        onErro={setErr}
        onAdicionar={async (v) => {
          if (v.dias) {
            let id = ''
            return agir(async () => {
              const r = await supabase.from('atividades_recorrentes').insert({ user_id: eu.id, bloco_numero: 1, descricao: v.texto, dias: v.dias }).select('id').single()
              erroDe(r); id = r.data!.id
              erroDe(await supabase.rpc('recorrentes_incorporar', { p_data: hoje }))
            }, `Repete ${diasTexto(v.dias)}.`, async () => {
              erroDe(await supabase.from('daily_tasks').delete().eq('recorrente_id', id).eq('user_id', eu.id)); erroDe(await supabase.from('atividades_recorrentes').delete().eq('id', id))
            })
          }
          let id = ''
          return agir(async () => { id = await novaEntrega(v.texto, v.prazo, v.pri, v.feita) },
            v.feita ? `Registrada como feita ${quando(v.prazo, hoje)}.` : v.prazo > hoje ? `Agendada para ${quando(v.prazo, hoje)}.` : 'Tarefa adicionada.', () => apagarMicro(id))
        }} />

      <div className="flex flex-wrap items-center gap-2">
        <Alternar rotulo="Período" valor={aba} onMudar={(a) => { setAba(a); setAberta('') }} opcoes={[['hoje', 'Hoje', conta('hoje')], ['prox', 'Próximos dias', conta('prox')], ['ok', 'Concluídas', conta('ok')]]} />
        <select className={inp + ' !w-auto'} aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}><option value="">Tudo</option><option value="e">Só entregas</option><option value="r">Só rotina</option></select>
        <input className={inp + ' min-w-[150px] flex-1'} type="search" placeholder="Buscar" aria-label="Buscar tarefa" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      <Card className="!p-0">
        {visiveis.length === 0 && !(aba === 'prox' && futuras.length > 0) && <div className="p-5"><Empty>{termo || tipo ? 'Nenhuma tarefa com esse filtro.' : aba === 'prox' ? 'Nada agendado para os próximos dias.' : 'Nenhuma tarefa aqui ainda.'}</Empty></div>}
        <ul className="divide-y divide-slate-100">
          {visiveis.map((i) => (
            <Linha key={i.chave} i={i} hoje={hoje} perfis={perfis} eu={eu} recorrentes={recorrentes} aberta={aberta === i.chave} ocupado={ocupado}
              onAbrir={() => setAberta(aberta === i.chave ? '' : i.chave)} onMarcar={() => marcar(i)}
              onAmanha={i.micro ? () => mudarMicro(i.micro!, { data_target: addDays(hoje, 1) }, 'Movida para amanhã.') : undefined}>
              <DetalheLinha i={i} eu={eu} recorrente={recorrentes.find((r) => r.id === i.tarefa?.recorrente_id)}
                onMicro={(v) => mudarMicro(i.micro!, v)} onErro={setErr} onExcluir={() => excluir(i)} onHistorico={() => setDetalhe(i.micro!.id)}
                onTexto={(v) => agir(() => gravarTarefa(i.tarefa!.id, { descricao: v }), 'Alteração salva.', () => gravarTarefa(i.tarefa!.id, { descricao: i.texto }))}
                onEntrega={() => agir(async () => { const r = await supabase.rpc('tarefa_para_entrega', { p_task: i.tarefa!.id }); erroDe(r); setAberta('m' + r.data) }, 'Agora conta como entrega.')}
                onParar={() => agir(async () => erroDe(await supabase.from('atividades_recorrentes').delete().eq('id', i.tarefa!.recorrente_id!)), 'Não repete mais. A de hoje continua na lista.')} />
            </Linha>
          ))}
          {aba === 'prox' && !tipo && futuras.filter((f) => !termo || semAcento(f.descricao).includes(termo)).map((f) => (
            <li key={f.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1 break-words">{f.descricao}<span className="mt-0.5 block text-xs text-slate-500">Agendada para {quando(f.data_alvo, hoje)}</span></span>
              <button className={btnG + ' ' + btnSm} disabled={ocupado} onClick={() => agir(async () => erroDe(await supabase.from('atividades_futuras').delete().eq('id', f.id)), 'Agendamento removido.', async () => erroDe(await supabase.from('atividades_futuras').insert({ user_id: eu.id, bloco_numero: 1, data_alvo: f.data_alvo, descricao: f.descricao })))}>Remover</button>
            </li>
          ))}
        </ul>
        {daAba.length > LIMITE && <p className="border-t border-slate-100 p-3 text-center text-xs text-slate-500">Mostrando as {LIMITE} mais recentes de {daAba.length}. Para ver todas, use a Visão geral.</p>}
      </Card>

      {aba === 'prox' && recorrentes.length > 0 && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold text-ink">Repetem na semana</h2>
          <ul className="divide-y divide-slate-100">
            {recorrentes.map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words">{r.descricao}<span className="mt-0.5 block text-xs text-slate-500">Repete {diasTexto(r.dias)}</span></span>
                <button className={btnG + ' ' + btnSm} disabled={ocupado} onClick={() => agir(async () => erroDe(await supabase.from('atividades_recorrentes').delete().eq('id', r.id)), 'Não repete mais.')}>Parar de repetir</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {aviso && (
        <div role="status" className="fixed inset-x-3 bottom-20 z-[45] mx-auto flex max-w-md items-center justify-between gap-4 rounded-lg bg-[#171a30] px-4 py-3 text-sm text-white shadow-xl md:bottom-6">
          <span>{aviso.texto}</span>
          {aviso.desfazer && <button className="font-semibold text-[#b9b4f5] hover:text-white" onClick={() => agir(aviso.desfazer!)}>Desfazer</button>}
        </div>
      )}
      {mDetalhe && <Detail m={mDetalhe} ativos={perfis} onClose={() => setDetalhe('')} onChanged={recarregar} />}
    </div>
  )
}

interface NovaTarefa { texto: string; prazo: string; pri: Crit; feita: boolean; dias: number[] | null }
function Nova({ hoje, itens, ocupado, onAdicionar, onMarcar, onErro }: { hoje: string; itens: Item[]; ocupado: boolean; onAdicionar: (v: NovaTarefa) => Promise<boolean>; onMarcar: (i: Item) => Promise<boolean>; onErro: (t: string) => void }) {
  const [texto, setTexto] = useState(''); const [prazo, setPrazo] = useState(hoje); const [pri, setPri] = useState<Crit>('media')
  const [rep, setRep] = useState<'' | 'util' | 'dias'>(''); const [dias, setDias] = useState<number[]>([]); const [feita, setFeita] = useState(false)
  const campo = useRef<HTMLInputElement>(null)
  useEffect(() => { setPrazo(hoje) }, [hoje])
  const igual = useMemo(() => parecida(texto, itens.filter((i) => !fechado(i) || i.fim === hoje)), [texto, itens, hoje])

  async function enviar(e: FormEvent) {
    e.preventDefault(); onErro('')
    const t = limpar(texto); if (!t) { campo.current?.focus(); return }
    if (rep === 'dias' && !dias.length) return onErro('Escolha ao menos um dia da semana.')
    if (!rep && feita && prazo > hoje) return onErro('Para lançar como feita, use a data de hoje ou anterior.')
    if (await onAdicionar({ texto: t, prazo: prazo || hoje, pri, feita: feita && !rep, dias: rep === 'util' ? [1, 2, 3, 4, 5] : rep ? [...dias].sort((a, b) => a - b) : null })) {
      setTexto(''); setPrazo(hoje); setPri('media'); setRep(''); setDias([]); setFeita(false); campo.current?.focus()
    }
  }
  const rot = 'flex items-center gap-2 text-sm text-slate-600'
  return (
    <Card>
      <form onSubmit={enviar} autoComplete="off">
        <div className="flex gap-2">
          <input ref={campo} className={inp + ' !text-base'} value={texto} maxLength={300} onChange={(e) => setTexto(e.target.value)} placeholder="O que você vai fazer? Escreva e aperte Enter" aria-label="Nova tarefa" />
          <button className={btnP} disabled={ocupado}>Adicionar</button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {!rep && <label className={rot}>Prazo <input type="date" className={inp + ' !w-auto !py-1.5'} value={prazo} onChange={(e) => setPrazo(e.target.value)} /></label>}
          {!rep && <label className={rot}>Prioridade <select className={inp + ' !w-auto !py-1.5'} value={pri} onChange={(e) => setPri(e.target.value as Crit)}>{(['alta', 'media', 'baixa'] as Crit[]).map((k) => <option key={k} value={k}>{CRIT_LABEL[k]}</option>)}</select></label>}
          <label className={rot}>Repetir <select className={inp + ' !w-auto !py-1.5'} value={rep} onChange={(e) => setRep(e.target.value as typeof rep)}><option value="">Não repete</option><option value="util">Todo dia útil</option><option value="dias">Dias da semana</option></select></label>
          {rep === 'dias' && <span className="flex flex-wrap gap-1">{DIAS_SEMANA.map((d, x) => { const on = dias.includes(x + 1); return <button key={d} type="button" aria-pressed={on} onClick={() => setDias((l) => (on ? l.filter((y) => y !== x + 1) : [...l, x + 1]))} className={'h-8 min-w-[2.6rem] rounded-md border text-xs font-medium ' + (on ? 'border-navy bg-navy text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50')}>{d}</button> })}</span>}
          {!rep && <label className={rot}><input type="checkbox" className="h-4 w-4 accent-green-600" checked={feita} onChange={(e) => setFeita(e.target.checked)} /> Já fiz</label>}
        </div>
      </form>
      {igual && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>Já está na lista: <b>{igual.texto}</b>{fechado(igual) ? ' (encerrada hoje)' : ''}</span>
          {!fechado(igual) && <button type="button" className={btnG + ' ' + btnSm} disabled={ocupado} onClick={async () => { if (await onMarcar(igual)) setTexto('') }}>Marcar essa como feita</button>}
        </div>
      )}
    </Card>
  )
}

function Linha({ i, hoje, perfis, eu, recorrentes, aberta, ocupado, onAbrir, onMarcar, onAmanha, children }: {
  i: Item; hoje: string; perfis: Prof[]; eu: Prof; recorrentes: Recorrente[]; aberta?: boolean; ocupado?: boolean; onAbrir?: () => void; onMarcar?: () => void; onAmanha?: () => void; children?: React.ReactNode
}) {
  const m = i.micro, t = i.tarefa, fim = fechado(i), hora = m?.concluido_em || t?.concluida_em
  const rec = t?.recorrente_id ? recorrentes.find((r) => r.id === t.recorrente_id) : undefined
  const autor = m && m.criado_por !== m.responsavel_id ? perfis.find((p) => p.id === m.criado_por)?.nome : undefined
  const notas = [
    i.cancelada ? 'Cancelada' : i.feita ? `Feita ${i.fim ? quando(i.fim, hoje) : ''}${hora && i.fim === hoje ? ' às ' + hhmm(hora) : ''}${m?.status_geral === 'concluido_parcial' ? ', com cancelamentos' : ''}` : '',
    !fim && !atrasado(i, hoje) && i.prazo > hoje ? 'Prazo ' + quando(i.prazo, hoje) : '',
    m && m.quantidade > 1 ? `${m.concluido} de ${m.quantidade} feitas` : m?.status_geral === 'em_andamento' ? 'Em andamento' : '',
    ehEntrega(i) ? 'Entrega' : 'Rotina',
    t?.fixa_id ? 'Definida pelo gestor' : rec ? 'Repete ' + diasTexto(rec.dias) : t && !t.pontual && !t.recorrente_id ? 'Repete todo dia' : '',
    autor ? 'Enviada por ' + autor : '', m?.observacoes ? 'Tem observação' : '',
  ].filter(Boolean)
  const parcial = !fim && m?.status_geral === 'em_andamento'
  return (
    <li className={aberta ? 'bg-slate-50/70' : ''}>
      <div className="flex items-start gap-3 px-4 py-3">
        <button type="button" role="checkbox" aria-checked={i.feita} disabled={!onMarcar || ocupado} onClick={onMarcar} aria-label={(fim ? 'Reabrir: ' : 'Concluir: ') + i.texto}
          className={'mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-md border-2 text-sm font-bold ' + (i.feita ? 'border-green-600 bg-green-600 text-white' : i.cancelada ? 'border-slate-300 bg-slate-100 text-slate-500' : parcial ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-slate-300 bg-white') + (onMarcar && !fim ? ' hover:border-green-600' : '')}>
          {i.feita ? '✓' : i.cancelada ? '–' : parcial ? '•' : ''}
        </button>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={onAbrir} aria-expanded={onAbrir ? !!aberta : undefined} disabled={!onAbrir}>
          <span className={'block break-words text-sm leading-snug ' + (fim ? 'text-slate-400 line-through' : 'font-medium text-ink')}>{i.texto}</span>
          <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
            {atrasado(i, hoje) && <span className="font-semibold text-red-600">Atrasada, prazo {quando(i.prazo, hoje)}</span>}
            {!fim && m?.criticidade === 'alta' && <span className="font-semibold text-amber-700">Prioridade alta</span>}
            {notas.map((n) => <span key={n}>{n}</span>)}
          </span>
        </button>
        {onAmanha && !fim && i.prazo <= hoje && <button type="button" className={btnG + ' ' + btnSm + ' flex-none'} disabled={ocupado} onClick={onAmanha}>Para amanhã</button>}
      </div>
      {aberta && <div className="px-4 pb-4 sm:pl-[52px]">{children}</div>}
    </li>
  )
}

/** Campo que só grava ao sair (ou Enter), para não salvar a cada letra. */
function Campo({ valor, onSalvar, ...p }: { valor: string | number; onSalvar: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  return <input key={valor} {...p} className={inp} defaultValue={valor} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} onBlur={(e) => { if (e.target.value !== String(valor)) { if (limpar(e.target.value)) onSalvar(limpar(e.target.value)); else e.target.value = String(valor) } }} />
}

function DetalheLinha({ i, eu, recorrente, onMicro, onErro, onExcluir, onHistorico, onTexto, onEntrega, onParar }: {
  i: Item; eu: Prof; recorrente?: Recorrente; onMicro: (v: Partial<Micro>) => void; onErro: (t: string) => void; onExcluir: () => void; onHistorico: () => void; onTexto: (v: string) => void; onEntrega: () => void; onParar: () => void
}) {
  const m = i.micro
  if (!m) {
    if (i.tarefa!.fixa_id) return <p className="text-sm text-slate-500">Definida pelo gestor: você só marca como feita.</p>
    return (
      <div className="space-y-3">
        <Field label="Tarefa"><Campo valor={i.texto} maxLength={300} onSalvar={onTexto} /></Field>
        <div className="flex flex-wrap gap-2">
          <button className={btnG + ' ' + btnSm} onClick={onEntrega}>Contar como entrega</button>
          {recorrente && <button className={btnG + ' ' + btnSm} onClick={onParar}>Parar de repetir</button>}
          <button className={btnG + ' ' + btnSm + ' !text-red-600'} onClick={onExcluir}>Excluir tarefa</button>
        </div>
        <p className="text-xs text-slate-500">{recorrente ? 'Como entrega, só a de hoje entra no total do mês; amanhã ela volta como rotina.' : i.tarefa!.pontual ? 'Fica só na lista de hoje. Como entrega, ela continua na lista até ser feita.' : 'Volta à lista todos os dias. Como entrega, ela deixa de repetir e fica na lista até ser feita.'}</p>
      </div>
    )
  }
  const podeExcluir = m.criado_por === eu.id || canAdmin(eu.perfil)
  function status(s: StatusGeral) {
    const v = paraStatus(m!, s)
    if (!v) return onErro('Informe em “Feitas” quantas foram concluídas antes de encerrar com cancelamentos.')
    onMicro(v)
  }
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Field label="Tarefa" className="col-span-2 md:col-span-4"><Campo valor={m.demanda} maxLength={300} onSalvar={(v) => onMicro({ demanda: v })} /></Field>
      <Field label="Prazo"><Campo type="date" valor={m.data_target || ''} onSalvar={(v) => onMicro({ data_target: v })} /></Field>
      <Field label="Prioridade"><select className={inp} value={m.criticidade} onChange={(e) => onMicro({ criticidade: e.target.value as Crit })}>{(['alta', 'media', 'baixa', ...(m.criticidade === 'recorrente' ? ['recorrente'] : [])] as Crit[]).map((k) => <option key={k} value={k}>{CRIT_LABEL[k]}</option>)}</select></Field>
      <Field label="Andamento"><select className={inp} value={m.status_geral} onChange={(e) => status(e.target.value as StatusGeral)}>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <div className="text-sm"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">Feitas / quantidade</span>
        <div className="flex items-center gap-1.5"><Campo type="number" min={0} max={m.quantidade} aria-label="Feitas" valor={m.concluido} onSalvar={(v) => onMicro(comFeitas(m, +v))} /><span>/</span><Campo type="number" min={1} aria-label="Quantidade total" valor={m.quantidade} onSalvar={(v) => onMicro(comQuantidade(m, +v))} /></div>
      </div>
      <Field label="Observação" className="col-span-2 md:col-span-4"><textarea key={m.observacoes || ''} className={inp} rows={2} defaultValue={m.observacoes || ''} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (m.observacoes || null)) onMicro({ observacoes: v }) }} /></Field>
      <label className="col-span-2 flex items-center gap-2 text-sm text-slate-600 md:col-span-4"><input type="checkbox" className="h-4 w-4" checked={!m.rotina} onChange={(e) => onMicro({ rotina: !e.target.checked })} /> Conta como entrega no total do mês</label>
      <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-4">
        <button className={btnG + ' ' + btnSm} onClick={onHistorico}>Comentários, anexos e histórico</button>
        {podeExcluir ? <button className={btnG + ' ' + btnSm + ' !text-red-600'} onClick={onExcluir}>Excluir tarefa</button> : <span className="text-xs text-slate-500">Enviada por outra pessoa. Se não vai fazer, marque como cancelada.</span>}
      </div>
    </div>
  )
}

/* ------------------------------------------------ Equipe ------------------------------------------------ */
function Equipe({ eu, hoje, micros, perfis, recarregar }: { eu: Prof; hoje: string; micros: Micro[]; perfis: Prof[]; recarregar: () => Promise<void> }) {
  const gestor = canViewAll(eu.perfil)
  const time = useMemo(() => perfis.filter((p) => p.ativo && !p.so_metas && p.id !== eu.id && (p.perfil === 'guardiao' || (gestor && p.perfil === 'analista'))), [perfis, eu.id, gestor])
  const [dias, setDias] = useState<Record<string, TarefaDia[]>>({})
  const [quem, setQuem] = useState('')
  const [aba, setAba] = useState<Aba>('hoje')
  const [err, setErr] = useState(''); const [ok, setOk] = useState('')
  const [v, setV] = useState({ para: '', texto: '', prazo: hoje, pri: 'media' as Crit }); const [busy, setBusy] = useState(false)

  useEffect(() => {
    let vivo = true
    supabase.from('daily_records').select(`user_id,daily_blocks(daily_tasks(${COLUNAS_TAREFA}))`).eq('data', hoje).then(({ data, error }) => {
      if (!vivo) return
      if (error) setErr(error.message)
      else setDias(Object.fromEntries((data as any[]).map((d) => [d.user_id, d.daily_blocks.flatMap((b: any) => b.daily_tasks)])))
    })
    return () => { vivo = false }
  }, [hoje, micros])

  const porPessoa = useMemo(() => time.map((p) => ({ p, abriu: !!dias[p.id], itens: montarItens(micros.filter((m) => m.responsavel_id === p.id), dias[p.id] || [], hoje) })), [time, micros, dias, hoje])
  const sel = porPessoa.find((x) => x.p.id === quem)
  const lista = sel ? sel.itens.filter((i) => naAba(i, aba, hoje)).sort(ordenar(hoje)).slice(0, 100) : []

  async function enviar(e: FormEvent) {
    e.preventDefault(); setErr(''); setOk('')
    const texto = limpar(v.texto)
    if (!v.para) return setErr('Escolha para quem é a tarefa.')
    if (!texto) return setErr('Escreva a tarefa.')
    if (!v.prazo || v.prazo < hoje) return setErr('Use um prazo de hoje em diante.')
    setBusy(true)
    const r = await supabase.from('microdeliveries').insert({ tipo_projeto: 'micro', criticidade: v.pri, responsavel_id: v.para, criado_por: eu.id, demanda: texto, data_target: v.prazo, quantidade: 1, a_iniciar: 1 })
    setBusy(false)
    if (r.error) return setErr(r.error.message)
    setOk(`Enviada para ${time.find((p) => p.id === v.para)?.nome}. ${v.prazo > hoje ? `Entra na lista em ${fmtDate(v.prazo)}.` : 'Já está no To do de hoje.'}`)
    setV({ ...v, texto: '', prazo: hoje, pri: 'media' }); recarregar()
  }

  return (
    <div className="space-y-4">
      {err && <Msg kind="erro">{err}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
      <Card>
        <form onSubmit={enviar} className="flex flex-wrap items-end gap-3" autoComplete="off">
          <Field label="Enviar tarefa para"><select className={inp} value={v.para} onChange={(e) => setV({ ...v, para: e.target.value })}><option value="">Escolha…</option>{time.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Field>
          <Field label="Tarefa" className="min-w-[220px] flex-1"><input className={inp} maxLength={300} value={v.texto} onChange={(e) => setV({ ...v, texto: e.target.value })} /></Field>
          <Field label="Prazo"><input type="date" min={hoje} className={inp} value={v.prazo} onChange={(e) => setV({ ...v, prazo: e.target.value })} /></Field>
          <Field label="Prioridade"><select className={inp} value={v.pri} onChange={(e) => setV({ ...v, pri: e.target.value as Crit })}>{(['alta', 'media', 'baixa'] as Crit[]).map((k) => <option key={k} value={k}>{CRIT_LABEL[k]}</option>)}</select></Field>
          <button className={btnP} disabled={busy}>Enviar</button>
        </form>
      </Card>
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[460px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2.5">Pessoa</th>{['Dia feito', 'Pendentes', 'Atrasadas', 'Entregas no mês'].map((h) => <th key={h} className="px-4 py-2.5 text-right">{h}</th>)}</tr></thead>
          <tbody>{porPessoa.map(({ p, abriu, itens }) => { const r = resumoDia(itens, hoje); return (
            <tr key={p.id} className={'border-t border-slate-100 ' + (quem === p.id ? 'bg-violet-50' : '')}>
              <td className="px-4 py-2.5"><button className="font-medium text-turq underline-offset-2 hover:underline" aria-pressed={quem === p.id} onClick={() => { setQuem(quem === p.id ? '' : p.id); setV((x) => ({ ...x, para: p.id })) }}>{p.nome}</button></td>
              <td className="px-4 py-2.5 text-right tabular-nums">{abriu ? r.pct + '%' : <span className="text-slate-400">não abriu</span>}</td><td className="px-4 py-2.5 text-right tabular-nums">{r.pendentes}</td>
              <td className={'px-4 py-2.5 text-right tabular-nums ' + (r.atrasadas ? 'font-semibold text-red-600' : '')}>{r.atrasadas}</td><td className="px-4 py-2.5 text-right tabular-nums">{r.entregasMes}</td>
            </tr>) })}</tbody>
        </table>
      </Card>
      {!sel ? <p className="text-center text-sm text-slate-500">Clique em uma pessoa para ver a lista dela.</p> : (
        <Card className="!p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3"><h2 className="font-semibold text-ink">{sel.p.nome}</h2><Alternar rotulo="Período" valor={aba} onMudar={(a) => setAba(a)} opcoes={[['hoje', 'Hoje'], ['prox', 'Próximos dias'], ['ok', 'Concluídas']]} /></div>
          {lista.length === 0 ? <div className="p-5"><Empty>Nenhuma tarefa aqui.</Empty></div> : <ul className="divide-y divide-slate-100">{lista.map((i) => <Linha key={i.chave} i={i} hoje={hoje} perfis={perfis} eu={eu} recorrentes={[]} />)}</ul>}
        </Card>
      )}
    </div>
  )
}
