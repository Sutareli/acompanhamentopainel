import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card, Empty, Msg } from '../components/ui'

/**
 * Cockpit › Comportamento de uso: o analista usa a ferramenta ao longo do dia ou marca tudo no fim?
 * Lê o log de atividade (migração 044) pelas funções cockpit_uso e cockpit_calor (045).
 * O selo é um sinal para conversar com a pessoa, nunca um veredito.
 */
const TZ = 'America/Sao_Paulo'
// Faixas (horário de Brasília) — iguais aos padrões da função no banco
const H_TARDE = 12, H_FIM = 16, H_ULTIMA = 17
// Limites do selo
const MIN_CHECKS = 10, MIN_DIAS = 3
const LOTE = { ultima: 50, rajada: 50, janelas: 2 }       // 🔴 se qualquer um for atingido
const CONTINUO = { ultima: 15, rajada: 15, janelas: 5 }   // 🟢 só se todos forem atendidos

type Uso = {
  id: string; nome: string; dias_uteis: number; acoes: number; dias_ativos: number; manha: number; tarde: number; fim: number
  checks: number; checks_ultima_hora: number; checks_em_rajada: number; rajadas: number; janelas_media: number | null
  checks_com_bloco: number; checks_fora_janela: number; primeiro_acesso_min: number | null; ultimo_acesso_min: number | null
}
type Calor = { dia: string; hora: number; n: number; checks: number }
type Selo = 'verde' | 'amarelo' | 'vermelho' | 'insuficiente'

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null)
const hm = (m: number | null) => (m === null ? '—' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0'))
const addDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const brData = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7)
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diaSem = (d: string) => SEM[new Date(d + 'T12:00:00Z').getUTCDay()]

export function classificar(u: Uso): { selo: Selo; motivos: string[] } {
  if (u.checks < MIN_CHECKS || u.dias_ativos < MIN_DIAS) return { selo: 'insuficiente', motivos: [`Poucos dados (${u.checks} checks em ${u.dias_ativos} dia(s); o selo precisa de ${MIN_CHECKS} checks em ${MIN_DIAS} dias).`] }
  const ult = pct(u.checks_ultima_hora, u.checks) ?? 0, raj = pct(u.checks_em_rajada, u.checks) ?? 0, jan = u.janelas_media ?? 0
  const lote: string[] = [], cont: string[] = []
  if (ult >= LOTE.ultima) lote.push(`${ult}% dos checks na última hora`)
  if (raj >= LOTE.rajada) lote.push(`${raj}% dos checks em rajadas`)
  if (jan <= LOTE.janelas) lote.push(`só ${jan} hora(s) com ação por dia`)
  if (lote.length) return { selo: 'vermelho', motivos: lote }
  if (ult <= CONTINUO.ultima && raj <= CONTINUO.rajada && jan >= CONTINUO.janelas) return { selo: 'verde', motivos: [`${ult}% na última hora, ${raj}% em rajadas, ${jan} hora(s) ativas por dia`] }
  if (ult > CONTINUO.ultima) cont.push(`${ult}% dos checks na última hora`)
  if (raj > CONTINUO.rajada) cont.push(`${raj}% dos checks em rajadas`)
  if (jan < CONTINUO.janelas) cont.push(`${jan} hora(s) com ação por dia`)
  return { selo: 'amarelo', motivos: cont }
}
const SELO_INFO: Record<Selo, { emoji: string; nome: string; cor: string; ordem: number }> = {
  vermelho: { emoji: '🔴', nome: 'Marcação em lote', cor: '#dc2626', ordem: 0 },
  amarelo: { emoji: '🟡', nome: 'Uso concentrado', cor: '#d97706', ordem: 1 },
  verde: { emoji: '🟢', nome: 'Uso contínuo', cor: '#16a34a', ordem: 2 },
  insuficiente: { emoji: '⚪', nome: 'Poucos dados', cor: '#94a3b8', ordem: 3 },
}

/** `pessoa`: quando preenchido, só as linhas dela entram na tela. */
export default function CockpitUso({ ini, fim, pessoa = '' }: { ini: string; fim: string; pessoa?: string }) {
  const [rows, setRows] = useState<Uso[]>([])
  const [sel, setSel] = useState(pessoa)
  const [calor, setCalor] = useState<Calor[]>([])
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    setCarregando(true); setErro('')
    supabase.rpc('cockpit_uso', { p_ini: ini, p_fim: fim }).then(({ data, error }) => {
      setCarregando(false)
      if (error) { setErro(error.message); return }
      setRows(((data as Uso[]) || []).filter((u) => !pessoa || u.id === pessoa))
    })
  }, [ini, fim, pessoa])

  const lista = useMemo(() => rows.map((u) => ({ u, c: classificar(u) })).sort((a, b) => SELO_INFO[a.c.selo].ordem - SELO_INFO[b.c.selo].ordem || a.u.nome.localeCompare(b.u.nome, 'pt-BR')), [rows])
  useEffect(() => { if (!sel && lista.length) setSel(lista[0].u.id) }, [lista, sel])
  useEffect(() => {
    if (!sel) return
    setCalor([])
    supabase.rpc('cockpit_calor', { p_user: sel, p_ini: ini, p_fim: fim }).then(({ data, error }) => { if (error) setErro(error.message); else setCalor((data as Calor[]) || []) })
  }, [sel, ini, fim])

  const dias = useMemo(() => {
    const out: string[] = []
    for (let d = fim, n = 0; d >= ini && n < 45; d = addDias(d, -1), n++) { const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w !== 0 && w !== 6) out.push(d) }
    return out
  }, [ini, fim])
  const horas = useMemo(() => {
    const hs = calor.map((c) => c.hora)
    const lo = Math.min(7, ...(hs.length ? hs : [7])), hi = Math.max(18, ...(hs.length ? hs : [18]))
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  }, [calor])
  const mapa = useMemo(() => { const m = new Map<string, Calor>(); calor.forEach((c) => m.set(c.dia + '|' + c.hora, c)); return m }, [calor])
  const maxN = Math.max(1, ...calor.map((c) => c.n))
  const nomeSel = rows.find((r) => r.id === sel)?.nome ?? ''

  return (
    <div className="space-y-4">
      <Msg kind="aviso">Este indicador serve para <b>puxar a conversa</b>, não como veredito. Uso concentrado pode ter motivo legítimo (reuniões, atendimento externo, dia de folga de sistema). Os horários de uso são registrados pela plataforma.</Msg>
      {erro && <Msg kind="erro">{erro}</Msg>}
      {carregando && <p className="text-sm text-slate-500">Carregando…</p>}

      <Card className="!p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="border-b border-linha text-left text-xs text-slate-500">
              <th className="px-4 py-2 font-medium">Analista</th><th className="font-medium">Perfil de uso</th><th className="font-medium">Manhã · tarde · fim</th>
              <th className="font-medium" title={`Checks feitos a partir das ${H_ULTIMA}h`}>Checks na última hora</th>
              <th className="font-medium" title="Rajada = 5 ou mais checks em até 3 minutos">Em rajadas</th>
              <th className="font-medium" title="Média de horas do dia com pelo menos uma ação">Horas ativas/dia</th>
              <th className="font-medium">1º → último acesso</th>
            </tr></thead>
            <tbody>
              {lista.map(({ u, c }) => {
                const t = u.manha + u.tarde + u.fim, i = SELO_INFO[c.selo]
                const pm = pct(u.manha, t) ?? 0, pt = pct(u.tarde, t) ?? 0, pf = t ? 100 - pm - pt : 0
                return (
                  <tr key={u.id} onClick={() => setSel(u.id)} className={'cursor-pointer border-b border-linha last:border-0 hover:bg-slate-50 ' + (u.id === sel ? 'bg-slate-100' : '')}>
                    <td className="px-4 py-3 align-top"><div className="font-medium text-ink">{u.nome}</div><div className="text-xs text-slate-500">{u.checks} checks · {u.dias_ativos}/{u.dias_uteis} dias com ação</div></td>
                    <td className="align-top"><div className="font-medium" style={{ color: i.cor }}>{i.emoji} {i.nome}</div><div className="max-w-[230px] text-xs text-slate-500">{c.motivos.join('; ')}</div></td>
                    <td className="align-top">
                      {t ? <><div className="flex h-2 w-36 overflow-hidden rounded-full bg-slate-200"><div style={{ width: pm + '%', background: '#38bdf8' }} /><div style={{ width: pt + '%', background: '#0d9488' }} /><div style={{ width: pf + '%', background: '#4f46b5' }} /></div>
                        <div className="mt-1 text-xs text-slate-600">{pm}% · {pt}% · {pf}%</div></> : '—'}
                    </td>
                    <td className="align-top font-semibold">{u.checks ? (pct(u.checks_ultima_hora, u.checks) ?? 0) + '%' : '—'}</td>
                    <td className="align-top">{u.checks ? <><b>{pct(u.checks_em_rajada, u.checks) ?? 0}%</b><div className="text-xs text-slate-500">{u.rajadas} rajada(s)</div></> : '—'}</td>
                    <td className="align-top font-semibold">{u.janelas_media ?? '—'}</td>
                    <td className="align-top tabular-nums">{hm(u.primeiro_acesso_min)} → {hm(u.ultimo_acesso_min)}</td>
                  </tr>
                )
              })}
              {!lista.length && !carregando && <tr><td colSpan={7} className="p-4"><Empty>Nenhum analista ativo.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
        <div className="border-t border-linha px-4 py-2 text-[11px] text-slate-500">
          <span className="mr-3"><i className="mr-1 inline-block h-2 w-3 rounded bg-[#38bdf8]" />manhã (antes das {H_TARDE}h)</span>
          <span className="mr-3"><i className="mr-1 inline-block h-2 w-3 rounded bg-[#0d9488]" />tarde ({H_TARDE}h–{H_FIM}h)</span>
          <span><i className="mr-1 inline-block h-2 w-3 rounded bg-[#4f46b5]" />fim do dia (a partir das {H_FIM}h)</span>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-ink">Mapa de calor — {nomeSel || '…'}</h2>
          <span className="text-xs text-slate-500">ações por hora (check, criar ou editar tarefa e atividade, status, comentário).{!pessoa && ' Clique numa linha da tabela para trocar de analista.'}</span>
        </div>
        <div className="overflow-x-auto">
          <div className="inline-block min-w-full">
            <div className="flex pl-14">{horas.map((h) => <div key={h} className="w-7 shrink-0 text-center text-[10px] text-slate-500">{h}h</div>)}</div>
            {dias.map((d) => (
              <div key={d} className="flex items-center">
                <div className="w-14 shrink-0 pr-2 text-right text-[11px] text-slate-500">{diaSem(d)} {brData(d)}</div>
                {horas.map((h) => {
                  const c = mapa.get(d + '|' + h)
                  return <div key={h} title={c ? `${brData(d)} ${h}h: ${c.n} ação(ões), ${c.checks} check(s)` : `${brData(d)} ${h}h: sem ação`}
                    className="m-px h-6 w-6 shrink-0 rounded-sm border border-slate-100" style={{ background: c ? `rgba(13,148,136,${(0.18 + 0.82 * c.n / maxN).toFixed(2)})` : '#f8fafc' }} />
                })}
              </div>
            ))}
          </div>
        </div>
        {!calor.length && <p className="mt-2 text-xs text-slate-500">Sem ações registradas neste período. O log guarda os horários a partir da ativação (30/11); antes disso só há os checks.</p>}
        <p className="mt-2 text-[11px] text-slate-500">Uso contínuo aparece como manchas espalhadas ao longo das horas; marcação em lote aparece como uma ou duas colunas escuras no fim do dia. Para o detalhe de um dia, use a aba <b>Linha do tempo</b>. Horário de Brasília ({TZ.split('/')[1].replace('_', ' ')}).</p>
      </Card>

      <Card>
        <h2 className="mb-1 text-sm font-semibold text-ink">Como o selo é calculado</h2>
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-600">
          <li>🔴 <b>Marcação em lote</b>: pelo menos {LOTE.ultima}% dos checks a partir das {H_ULTIMA}h, ou {LOTE.rajada}% ou mais em rajadas (5+ checks em 3 min), ou {LOTE.janelas} hora(s) ativas por dia ou menos.</li>
          <li>🟢 <b>Uso contínuo</b>: no máximo {CONTINUO.ultima}% na última hora, no máximo {CONTINUO.rajada}% em rajadas e {CONTINUO.janelas}+ horas ativas por dia.</li>
          <li>🟡 <b>Uso concentrado</b>: o que fica entre os dois.</li>
          <li>⚪ <b>Poucos dados</b>: menos de {MIN_CHECKS} checks ou menos de {MIN_DIAS} dias com ação no período.</li>
          <li>Só entram dias úteis e ações do próprio analista nos próprios itens. Importações e ajustes feitos por gestores não contam.</li>
        </ul>
      </Card>
    </div>
  )
}
