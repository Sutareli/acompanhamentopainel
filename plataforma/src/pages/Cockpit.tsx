import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Jornadas from './Jornadas'
import { useAuth } from '../auth/AuthContext'
import { todayStr } from '../lib/rules'
import CockpitGeral from './CockpitGeral'
import { C } from '../lib/cockpitUi'
import CockpitUso from './CockpitUso'
import CockpitRanking from './CockpitRanking'
import { ABAS_DA_EQUIPE, gravarPessoa, lerPessoa, recortarPessoa } from '../lib/cockpitPessoa'
import MeuRanking from './MeuRanking'
import { Bar, btnG, btnP, btnSm, Card, Empty, Field, inp, Msg } from '../components/ui'

/**
 * Cockpit de acompanhamento dos analistas (Diretor, Gerente e Analista Sr).
 *  · Visão geral: indicadores por analista no período
 *  · C-SAT por carteira: C-SAT dos clientes de cada analista
 *  · Linha do tempo: jornada do dia (uso da ferramenta + blocos + checks + ações) e semana
 *  · Carteiras: quais clientes são de cada analista
 * Com uma pessoa escolhida no topo, todas as abas mostram só os dados dela (lib/cockpitPessoa.ts).
 * Os cálculos ficam no banco (migração 043). Permissão: is_viewer_all() nas funções; escrita da carteira: is_manager().
 */
const TZ = 'America/Sao_Paulo'
type Aba = 'geral' | 'ranking' | 'csat' | 'uso' | 'tempo' | 'carteiras' | 'jornadas'

export type Resumo = {
  id: string; nome: string; perfil: string; dias_uteis: number; dias_com_acesso: number; dias_com_jornada: number
  tarefas: number; feitas: number; fixas: number; fixas_feitas: number; blocos_finalizados: number
  primeiro_acesso_min: number | null; primeiro_check_min: number | null
  ativ_prazo: number; ativ_perdidas: number; ativ_abertas: number; ativ_atrasadas_total: number
  melhorias_abertas: number; melhorias_atrasadas: number; clientes: string[]
  chamados_carteira_abertos: number; chamados_carteira_periodo: number; chamados_carteira_fora: number
}
type CsatCli = { cliente: string; analista_id: string | null; n: number; prom: number }
export type CsatRes = { geral: { n: number; prom: number }; clientes: CsatCli[]; carteira_sem_resposta: { cliente: string; analista_id: string }[] }
type Dia = { id: string; dia: string; acessou: boolean; primeiro: string | null; ultimo: string | null; tarefas: number; feitas: number; primeiro_check: string | null; ultimo_check: string | null; feriado: boolean }
type Linha = {
  acesso: { primeiro: string; ultimo: string; origem: string; pings: number } | null
  sessoes: { ini: string; fim: string; pings: number }[]
  blocos: { numero: number; nome: string; iniciado_em: string | null; finalizado_em: string | null; em_execucao_desde: string | null; acumulado_seg: number; planejado_min: number }[]
  checks: { em: string; descricao: string; bloco: number; fixa: boolean }[]
  tarefas_dia: { total: number; feitas: number }
  acoes: { em: string; tabela: string; acao: string }[]
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null)
const fmtPct = (v: number | null) => (v === null ? '—' : v + '%')
const hm = (min: number | null) => (min === null || min === undefined ? '—' : String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(Math.round(min % 60)).padStart(2, '0'))
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—')
const minDia = (iso: string) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso))
  return (+(p.find((x) => x.type === 'hour')?.value ?? 0) % 24) * 60 + +(p.find((x) => x.type === 'minute')?.value ?? 0)
}
const addDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const brData = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7)
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diaSem = (d: string) => SEM[new Date(d + 'T12:00:00Z').getUTCDay()]
/** verde = bom, âmbar = atenção, vermelho = crítico. "pior" = quanto maior, pior. */
const cor = (v: number | null, bom: number, ruim: number, pior = true) => {
  if (v === null) return '#94a3b8'
  const ok = pior ? v <= bom : v >= bom
  const mal = pior ? v > ruim : v < ruim
  return ok ? '#16a34a' : mal ? '#dc2626' : '#d97706'
}

/** `proprio`: o analista vê somente o próprio cockpit (o banco também só devolve os dados dele). */
export default function Cockpit({ proprio = false }: { proprio?: boolean }) {
  const { profile } = useAuth()
  const hoje = todayStr()
  const [abaEscolhida, setAba] = useState<Aba>('geral')
  const [pessoa, setPessoaSt] = useState(() => lerPessoa(profile?.id ?? ''))   // '' = toda a equipe
  const setPessoa = (id: string) => { gravarPessoa(profile?.id ?? '', id); setPessoaSt(id) }
  const aba: Aba = pessoa && ABAS_DA_EQUIPE.includes(abaEscolhida) ? 'geral' : abaEscolhida
  const [ini, setIni] = useState(hoje.slice(0, 8) + '01')
  const [fim, setFim] = useState(hoje)
  const [resumoTodos, setResumo] = useState<Resumo[]>([])
  const [csatTodos, setCsat] = useState<CsatRes | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const { resumo, csat } = useMemo(() => recortarPessoa(resumoTodos, csatTodos, pessoa), [resumoTodos, csatTodos, pessoa])
  const opcoes = useMemo(() => [...resumoTodos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [resumoTodos])
  const nomes = useMemo(() => Object.fromEntries(resumo.map((r) => [r.id, r.nome])), [resumo])

  const carregar = useCallback(async () => {
    if (!ini || !fim || fim < ini) { setErro('Período inválido.'); return }
    setCarregando(true); setErro('')
    const [a, b] = await Promise.all([supabase.rpc('cockpit_resumo', { p_ini: ini, p_fim: fim }), supabase.rpc('cockpit_csat', { p_ini: ini, p_fim: fim })])
    setCarregando(false)
    if (a.error || b.error) { setErro((a.error || b.error)!.message); return }
    setResumo((a.data as Resumo[]) || []); setCsat(b.data as CsatRes)
  }, [ini, fim])
  useEffect(() => { carregar() }, [carregar])

  const preset = (k: 'mes' | '7' | '30' | 'mesant') => {
    if (k === 'mes') { setIni(hoje.slice(0, 8) + '01'); setFim(hoje) }
    else if (k === '7') { setIni(addDias(hoje, -6)); setFim(hoje) }
    else if (k === '30') { setIni(addDias(hoje, -29)); setFim(hoje) }
    else { const p = addDias(hoje.slice(0, 8) + '01', -1); setIni(p.slice(0, 8) + '01'); setFim(p) }
  }

  const abas: [Aba, string][] = ([['geral', 'Visão geral'], ['ranking', proprio ? 'Meu ranking' : 'Ranking'], ['csat', proprio ? 'C-SAT da minha carteira' : 'C-SAT por carteira'], ['uso', 'Comportamento de uso'], ['tempo', 'Linha do tempo'], ['carteiras', 'Carteiras'], ['jornadas', 'Jornadas']] as [Aba, string][]).filter(([k]) => (!proprio || k !== 'carteiras') && (k !== 'jornadas' || (proprio && !!profile?.lidera_guardioes)) && !(pessoa && ABAS_DA_EQUIPE.includes(k)))

  const presetAtivo = (() => {
    if (fim !== hoje && ini !== addDias(hoje.slice(0, 8) + '01', -1).slice(0, 8) + '01') return ''
    if (ini === hoje.slice(0, 8) + '01' && fim === hoje) return 'mes'
    if (ini === addDias(hoje, -6) && fim === hoje) return '7'
    if (ini === addDias(hoje, -29) && fim === hoje) return '30'
    const p = addDias(hoje.slice(0, 8) + '01', -1)
    return ini === p.slice(0, 8) + '01' && fim === p ? 'mesant' : ''
  })()
  const btnP2 = (k: string) => 'rounded-lg border px-2.5 py-1 text-xs font-medium ' + (presetAtivo === k ? 'border-[#6554A4] bg-[#6554A4] text-white' : 'border-[#E4E8F0] bg-white text-[#263653] hover:bg-[#F7F8FB]')

  return (
    <div className="-m-1 rounded-2xl p-4 sm:p-5" style={{ background: C.fundo }}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold" style={{ color: C.navy }}>{pessoa ? 'Cockpit de ' + (resumo[0]?.nome ?? '…') : proprio ? (profile?.lidera_guardioes ? 'Meu cockpit e dos guardiões' : 'Meu cockpit') : 'Cockpit'}</h1>
          <p className="text-sm text-slate-500">{pessoa ? 'Mostrando somente os dados desta pessoa, em todas as abas.' : proprio ? (profile?.lidera_guardioes ? 'Seu acompanhamento e o dos Guardiões que você lidera: prazo, uso da ferramenta, C-SAT da carteira e jornada do dia.' : 'Seu acompanhamento: prazo das atividades, uso da ferramenta, C-SAT da sua carteira e jornada do dia.') : 'Acompanhamento dos analistas: prazo, uso da ferramenta, C-SAT da carteira e jornada do dia.'}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {/* com alguém escolhido, a lista de nomes também some: só fica o botão para voltar à equipe */}
          {pessoa
            ? <button className={btnG + ' ' + btnSm} onClick={() => setPessoa('')}>Ver toda a equipe</button>
            : resumoTodos.length > 1 && <Field label="Pessoa"><select className={inp} value="" onChange={(e) => setPessoa(e.target.value)}>
                <option value="">Toda a equipe</option>
                {opcoes.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
              </select></Field>}
          {/* o ranking fecha por mês e tem o próprio seletor */}
          {aba !== 'ranking' && <>
          <Field label="De"><input type="date" className={inp} value={ini} max={fim} onChange={(e) => setIni(e.target.value)} /></Field>
          <Field label="Até"><input type="date" className={inp} value={fim} min={ini} max={hoje} onChange={(e) => setFim(e.target.value)} /></Field>
          <button className={btnP2('7')} onClick={() => preset('7')}>7 dias</button>
          <button className={btnP2('30')} onClick={() => preset('30')}>30 dias</button>
          <button className={btnP2('mes')} onClick={() => preset('mes')}>Este mês</button>
          <button className={btnP2('mesant')} onClick={() => preset('mesant')}>Mês anterior</button>
          </>}
        </div>
      </div>

      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-linha">
        {abas.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
            className={'whitespace-nowrap border-b-2 px-4 py-2 text-sm ' + (aba === k ? 'border-[#6554A4] font-semibold text-[#263653]' : 'border-transparent text-slate-500 hover:text-[#263653]')}>{l}</button>
        ))}
      </div>

      {erro && <Msg kind="erro">{erro}</Msg>}
      {carregando && !resumoTodos.length && <p className="text-sm text-slate-500">Carregando…</p>}

      {aba === 'geral' && (!pessoa || resumoTodos.length > 0) && <CockpitGeral resumo={resumo} csat={csat} individual={!!pessoa} />}
      {aba === 'ranking' && (proprio ? <MeuRanking /> : <CockpitRanking />)}
      {aba === 'csat' && <CsatCarteira resumo={resumo} csat={csat} nomes={nomes} />}
      {aba === 'uso' && <CockpitUso key={pessoa} ini={ini} fim={fim} pessoa={pessoa} />}
      {aba === 'tempo' && <Tempo key={pessoa} individual={!!pessoa} resumo={resumo} ini={ini} fim={fim} hoje={hoje} />}
      {aba === 'jornadas' && <Jornadas embedded />}
      {aba === 'carteiras' && <Carteiras resumo={resumo} nomes={nomes} onSalvo={carregar} uid={profile!.id} />}
    </div>
  )
}

/* ───────────── C-SAT por carteira ───────────── */
function CsatCarteira({ resumo, csat, nomes }: { resumo: Resumo[]; csat: CsatRes | null; nomes: Record<string, string> }) {
  if (!csat) return <p className="text-sm text-slate-500">Carregando…</p>
  const semDono = csat.clientes.filter((c) => !c.analista_id)
  const grupos = resumo.map((r) => ({ r, cli: csat.clientes.filter((c) => c.analista_id === r.id) }))
  const linha = (c: CsatCli) => {
    const v = pct(c.prom, c.n)
    return (
      <div key={c.cliente} className="grid grid-cols-[1fr_auto_64px] items-center gap-3 py-1.5 text-sm">
        <div className="min-w-0"><div className="truncate">{c.cliente || '(sem operação)'}</div><Bar pct={v ?? 0} color={cor(v, 80, 60, false)} /></div>
        <span className="text-xs text-slate-500">{c.n} resp.</span>
        <b className="text-right" style={{ color: cor(v, 80, 60, false) }}>{fmtPct(v)}</b>
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">C-SAT = respostas de operadores com nota 4 ou 5 ÷ total de respostas de operadores, no período, dos clientes da carteira de cada analista (cadastre em <b>Carteiras</b>). Mesmo número do painel C-SAT Rocco em Performance; respostas de gestores (Executiva) ficam fora.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {grupos.map(({ r, cli }) => {
          const n = cli.reduce((a, c) => a + c.n, 0), p = cli.reduce((a, c) => a + c.prom, 0), v = pct(p, n)
          const sem = csat.carteira_sem_resposta.filter((x) => x.analista_id === r.id)
          return (
            <Card key={r.id}>
              <div className="mb-2 flex items-baseline justify-between"><h2 className="font-semibold text-ink">{r.nome}</h2>
                <span className="text-2xl font-semibold" style={{ color: cor(v, 80, 60, false) }}>{fmtPct(v)}</span></div>
              <div className="mb-2 text-xs text-slate-500">{n} respostas · {r.clientes.length} cliente(s) na carteira</div>
              {!r.clientes.length ? <Empty>Carteira ainda não cadastrada.</Empty> : (
                <div className="divide-y divide-linha">{cli.map(linha)}</div>
              )}
              {sem.length > 0 && <p className="mt-2 text-xs text-slate-500">Sem respostas no período: {sem.map((s) => s.cliente).join(', ')}</p>}
            </Card>
          )
        })}
      </div>
      {semDono.length > 0 && (
        <Card>
          <h2 className="mb-1 font-semibold text-ink">Clientes sem responsável cadastrado</h2>
          <p className="mb-2 text-xs text-slate-500">Há respostas de C-SAT destes clientes, mas eles não estão na carteira de nenhum analista.</p>
          <div className="divide-y divide-linha">{semDono.map(linha)}</div>
        </Card>
      )}
      <span className="hidden">{Object.keys(nomes).length}</span>
    </div>
  )
}

/* ───────────── Linha do tempo ───────────── */
const COR_ACAO: Record<string, string> = { microdeliveries: '#4f46b5', backlog_melhorias: '#0d9488', ideas: '#d97706', agenda: '#64748b', imprevistos: '#dc2626', profiles: '#64748b' }
const TAB_LABEL: Record<string, string> = { microdeliveries: 'Projetos e atividades', backlog_melhorias: 'Melhorias', ideas: 'Banco de ideias', agenda: 'Agenda', imprevistos: 'Imprevistos', profiles: 'Perfil' }
const ACAO_LABEL: Record<string, string> = { INSERT: 'criou', UPDATE: 'atualizou', DELETE: 'excluiu', insert: 'criou', update: 'atualizou', delete: 'excluiu' }

function Tempo({ resumo, ini, fim, hoje, individual }: { individual: boolean; resumo: Resumo[]; ini: string; fim: string; hoje: string }) {
  const [uid, setUid] = useState('')
  const [dia, setDia] = useState(hoje)
  const [semana, setSemana] = useState<Dia[]>([])
  const [linha, setLinha] = useState<Linha | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => { if (!uid && resumo.length) setUid(resumo[0].id) }, [resumo, uid])

  // semana (até 14 dias terminando no dia escolhido, só dias úteis)
  useEffect(() => {
    if (!uid) return
    const de = addDias(dia, -13)
    supabase.rpc('cockpit_dias', { p_ini: de, p_fim: dia }).then(({ data, error }) => {
      if (error) setErro(error.message); else setSemana(((data as Dia[]) || []).filter((d) => d.id === uid))
    })
  }, [uid, dia])
  useEffect(() => {
    if (!uid) return
    setLinha(null)
    supabase.rpc('cockpit_timeline', { p_user: uid, p_dia: dia }).then(({ data, error }) => {
      if (error) setErro(error.message); else { setErro(''); setLinha(data as Linha) }
    })
  }, [uid, dia])

  const eventos = useMemo(() => {
    if (!linha) return []
    const e: { m: number; txt: string; tipo: string }[] = []
    if (linha.acesso) e.push({ m: minDia(linha.acesso.primeiro), txt: 'Abriu a plataforma', tipo: 'uso' })
    linha.checks.forEach((c) => e.push({ m: minDia(c.em), txt: `Concluiu${c.fixa ? ' (fixa)' : ''}: ${c.descricao} (bloco ${c.bloco})`, tipo: 'check' }))
    linha.blocos.forEach((b) => {
      if (b.iniciado_em) e.push({ m: minDia(b.iniciado_em), txt: `Iniciou o bloco ${b.numero} — ${b.nome}`, tipo: 'bloco' })
      if (b.finalizado_em) e.push({ m: minDia(b.finalizado_em), txt: `Finalizou o bloco ${b.numero} — ${b.nome}`, tipo: 'bloco' })
    })
    linha.acoes.forEach((a) => e.push({ m: minDia(a.em), txt: `${ACAO_LABEL[a.acao] || a.acao} em ${TAB_LABEL[a.tabela] || a.tabela}`, tipo: 'acao' }))
    if (linha.acesso) e.push({ m: minDia(linha.acesso.ultimo), txt: 'Último sinal de uso', tipo: 'uso' })
    return e.sort((a, b) => a.m - b.m)
  }, [linha])

  // faixa de horas exibida: cobre todos os eventos, no mínimo 07h–19h
  const [h0, h1] = useMemo(() => {
    const ms = eventos.map((e) => e.m)
    const lo = Math.min(7 * 60, ...(ms.length ? ms : [7 * 60])), hi = Math.max(19 * 60, ...(ms.length ? ms : [19 * 60]))
    return [Math.floor(lo / 60) * 60, Math.ceil((hi + 1) / 60) * 60]
  }, [eventos])
  const pos = (m: number) => ((m - h0) / (h1 - h0)) * 100
  const horas = Array.from({ length: (h1 - h0) / 60 + 1 }, (_, i) => h0 + i * 60)

  const faixa = (a: string, b: string, c: string, k: string, tt: string) => {
    const x = Math.max(0, pos(minDia(a))), w = Math.max(0.5, pos(minDia(b)) - x)
    return <div key={k} title={tt} className="absolute top-1 h-5 rounded" style={{ left: x + '%', width: w + '%', background: c }} />
  }
  const semUso = linha && !linha.sessoes.length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {!individual && <Field label="Analista"><select className={inp} value={uid} onChange={(e) => setUid(e.target.value)}>{resumo.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</select></Field>}
        <Field label="Dia"><input type="date" className={inp} value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} /></Field>
        <button className={btnG + ' ' + btnSm} onClick={() => setDia(addDias(dia, -1))}>Dia anterior</button>
        <button className={btnG + ' ' + btnSm} disabled={dia >= hoje} onClick={() => setDia(addDias(dia, 1))}>Próximo dia</button>
      </div>
      {erro && <Msg kind="erro">{erro}</Msg>}

      <Card>
        <h2 className="mb-2 font-semibold text-ink">Últimos dias úteis</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Dia</th><th className="font-medium">Acesso</th><th className="font-medium">1º check → último</th><th className="font-medium">Tarefas</th></tr></thead>
            <tbody>
              {[...semana].reverse().map((d) => (
                <tr key={d.dia} onClick={() => setDia(d.dia)} className={'cursor-pointer border-t border-linha hover:bg-slate-50 ' + (d.dia === dia ? 'bg-slate-100' : '')}>
                  <td className="py-1.5">{diaSem(d.dia)} {brData(d.dia)}{d.feriado && <span className="ml-1 text-xs text-slate-400">feriado</span>}</td>
                  <td>{d.acessou ? <>{hora(d.primeiro)} → {hora(d.ultimo)}</> : <span className={d.feriado ? 'text-slate-400' : 'text-red-600'}>{d.feriado ? '—' : 'não acessou'}</span>}</td>
                  <td>{d.primeiro_check ? <>{hora(d.primeiro_check)} → {hora(d.ultimo_check)}</> : '—'}</td>
                  <td>{d.tarefas ? <b style={{ color: cor(pct(d.feitas, d.tarefas), 80, 60, false) }}>{d.feitas}/{d.tarefas}</b> : '—'}</td>
                </tr>
              ))}
              {!semana.length && <tr><td colSpan={4} className="py-3 text-center text-slate-500">Sem dias úteis no intervalo.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-ink">{diaSem(dia)} {brData(dia)} — jornada</h2>
          {linha && <span className="text-xs text-slate-600">
            {linha.acesso ? <>Acesso {hora(linha.acesso.primeiro)} → {hora(linha.acesso.ultimo)} · </> : 'Sem acesso registrado · '}
            tarefas {linha.tarefas_dia.feitas}/{linha.tarefas_dia.total}</span>}
        </div>
        {!linha ? <p className="text-sm text-slate-500">Carregando…</p> : (
          <>
            <div className="relative ml-24 h-5">
              {horas.map((m) => <span key={m} className="absolute -translate-x-1/2 text-[11px] text-slate-500" style={{ left: pos(m) + '%' }}>{String(m / 60).padStart(2, '0')}h</span>)}
            </div>
            {([
              ['Ferramenta aberta', () => (<>
                {linha.acesso && !linha.sessoes.length && faixa(linha.acesso.primeiro, linha.acesso.ultimo, '#cbd5e1', 'span', 'Do primeiro ao último sinal de uso (sem detalhe de horários)')}
                {linha.sessoes.map((s, i) => faixa(s.ini, s.fim === s.ini ? new Date(new Date(s.ini).getTime() + 10 * 60000).toISOString() : s.fim, '#0d9488', 's' + i, `Sessão ${hora(s.ini)} → ${hora(s.fim)}`))}
              </>)],
              ['Blocos', () => linha.blocos.filter((b) => b.iniciado_em).map((b) => faixa(b.iniciado_em!, b.finalizado_em || b.em_execucao_desde || new Date().toISOString(), b.finalizado_em ? '#4f46b5' : '#a5b4fc', 'b' + b.numero, `Bloco ${b.numero} — ${b.nome}: ${hora(b.iniciado_em)} → ${b.finalizado_em ? hora(b.finalizado_em) : 'em andamento'}`))],
              ['Checks', () => linha.checks.map((c, i) => <div key={i} title={`${hora(c.em)} · ${c.descricao}`} className="absolute top-2 h-3 w-3 -translate-x-1/2 rounded-full" style={{ left: pos(minDia(c.em)) + '%', background: c.fixa ? '#d97706' : '#16a34a' }} />)],
              ['Ações na ferramenta', () => linha.acoes.map((a, i) => <div key={i} title={`${hora(a.em)} · ${ACAO_LABEL[a.acao] || a.acao} em ${TAB_LABEL[a.tabela] || a.tabela}`} className="absolute top-1 h-5 w-0.5" style={{ left: pos(minDia(a.em)) + '%', background: COR_ACAO[a.tabela] || '#64748b' }} />)],
            ] as [string, () => ReactNode][]).map(([rotulo, desenho]) => (
              <div key={rotulo} className="flex items-center">
                <div className="w-24 shrink-0 pr-2 text-xs text-slate-600">{rotulo}</div>
                <div className="relative h-7 flex-1 border-t border-linha">
                  {horas.map((m) => <div key={m} className="absolute inset-y-0 w-px bg-slate-100" style={{ left: pos(m) + '%' }} />)}
                  {desenho()}
                </div>
              </div>
            ))}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span><i className="mr-1 inline-block h-2 w-3 rounded bg-[#0d9488]" />ferramenta aberta (sessões)</span>
              <span><i className="mr-1 inline-block h-2 w-3 rounded bg-[#4f46b5]" />bloco finalizado</span>
              <span><i className="mr-1 inline-block h-2 w-3 rounded bg-[#a5b4fc]" />bloco em andamento</span>
              <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[#16a34a]" />check</span>
              <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[#d97706]" />check de atividade fixa</span>
            </div>
            {semUso && linha.acesso && <p className="mt-2 text-xs text-slate-500">Os horários detalhados de uso começaram a ser guardados após a atualização do Cockpit; neste dia só existe o primeiro e o último sinal de uso.</p>}
            {!linha.acesso && !linha.checks.length && !linha.blocos.length && <div className="mt-3"><Empty>Nada registrado neste dia.</Empty></div>}
          </>
        )}
      </Card>

      {linha && eventos.length > 0 && (
        <Card>
          <h2 className="mb-2 font-semibold text-ink">Sequência do dia</h2>
          <ol className="divide-y divide-linha text-sm">
            {eventos.map((e, i) => (
              <li key={i} className="flex gap-3 py-1.5"><span className="w-12 shrink-0 tabular-nums text-slate-500">{hm(e.m)}</span><span>{e.txt}</span></li>
            ))}
          </ol>
        </Card>
      )}
      <span className="hidden">{ini}{fim}</span>
    </div>
  )
}

/* ───────────── Carteiras ───────────── */
type Vinculo = { cliente: string; analista_id: string }
function Carteiras({ resumo, nomes, onSalvo, uid }: { resumo: Resumo[]; nomes: Record<string, string>; onSalvo: () => void; uid: string }) {
  const [vinc, setVinc] = useState<Vinculo[]>([])
  const [clientes, setClientes] = useState<string[]>([])
  const [novo, setNovo] = useState('')
  const [busca, setBusca] = useState('')
  const [msg, setMsg] = useState<{ k: 'ok' | 'erro'; t: string } | null>(null)

  const carregar = useCallback(async () => {
    const v = await supabase.from('analista_clientes').select('cliente,analista_id')
    if (v.error) { setMsg({ k: 'erro', t: v.error.message }); return }
    setVinc((v.data as Vinculo[]) || [])
    // clientes conhecidos: C-SAT (todo o histórico) + chamados do backlog
    const set = new Set<string>()
    const cs = await supabase.rpc('cockpit_csat', { p_ini: '2000-01-01', p_fim: todayStr() })
    ;((cs.data as CsatRes | null)?.clientes || []).forEach((c) => c.cliente && set.add(c.cliente.trim()))
    for (let p = 0; p < 10; p++) {
      const r = await supabase.from('backlog_chamados').select('cliente').range(p * 1000, p * 1000 + 999)
      if (r.error || !r.data?.length) break
      r.data.forEach((x: { cliente: string | null }) => x.cliente && set.add(x.cliente.trim()))
      if (r.data.length < 1000) break
    }
    ;((v.data as Vinculo[]) || []).forEach((x) => set.add(x.cliente))
    setClientes([...set].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR')))
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const donoDe = (c: string) => vinc.find((v) => v.cliente.trim().toLowerCase() === c.trim().toLowerCase())?.analista_id || ''
  const atribuir = async (cliente: string, analista: string) => {
    setMsg(null)
    const atual = vinc.find((v) => v.cliente.trim().toLowerCase() === cliente.trim().toLowerCase())
    let err
    if (!analista) err = (await supabase.from('analista_clientes').delete().eq('cliente', atual?.cliente ?? cliente.trim())).error
    else if (atual) err = (await supabase.from('analista_clientes').update({ analista_id: analista, atualizado_em: new Date().toISOString(), atualizado_por: uid }).eq('cliente', atual.cliente)).error
    else err = (await supabase.from('analista_clientes').insert({ cliente: cliente.trim(), analista_id: analista, atualizado_por: uid })).error
    if (err) { setMsg({ k: 'erro', t: err.message }); return }
    setVinc((p) => analista ? [...p.filter((v) => v.cliente.trim().toLowerCase() !== cliente.trim().toLowerCase()), { cliente: cliente.trim(), analista_id: analista }] : p.filter((v) => v.cliente.trim().toLowerCase() !== cliente.trim().toLowerCase()))
    onSalvo()
  }
  const lista = clientes.filter((c) => c.toLowerCase().includes(busca.trim().toLowerCase()))
  const contagem = (id: string) => vinc.filter((v) => v.analista_id === id).length

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Defina de qual analista é cada cliente. A lista reúne os clientes do C-SAT e dos chamados; cada cliente pertence a um único analista. O nome precisa ser igual ao usado nas bases.</p>
      {msg && <Msg kind={msg.k}>{msg.t}</Msg>}
      <div className="flex flex-wrap gap-2 text-xs text-slate-600">{resumo.map((r) => <span key={r.id} className="rounded border border-linha bg-white px-2 py-1">{r.nome}: <b>{contagem(r.id)}</b></span>)}
        <span className="rounded border border-linha bg-white px-2 py-1">Sem analista: <b>{clientes.filter((c) => !donoDe(c)).length}</b></span></div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Buscar cliente" className="w-64"><input className={inp} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do nome" /></Field>
        <Field label="Adicionar cliente que não está na lista" className="w-64"><input className={inp} value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Nome exato do cliente" /></Field>
        <button className={btnP + ' ' + btnSm} disabled={!novo.trim()} onClick={() => { const n = novo.trim(); setClientes((p) => (p.some((x) => x.toLowerCase() === n.toLowerCase()) ? p : [...p, n].sort((a, b) => a.localeCompare(b, 'pt-BR')))); setNovo(''); setBusca(n) }}>Adicionar à lista</button>
      </div>
      <Card className="!p-0">
        <div className="divide-y divide-linha">
          {lista.map((c) => (
            <div key={c} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0 truncate text-sm">{c}</span>
              <select aria-label={'Analista de ' + c} className={inp + ' !w-52 shrink-0'} value={donoDe(c)} onChange={(e) => atribuir(c, e.target.value)}>
                <option value="">— sem analista —</option>
                {resumo.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
              </select>
            </div>
          ))}
          {!lista.length && <div className="p-4"><Empty>Nenhum cliente encontrado.</Empty></div>}
        </div>
      </Card>
      <span className="hidden">{Object.keys(nomes).length}</span>
    </div>
  )
}
