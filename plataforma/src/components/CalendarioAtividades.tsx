import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { BLOCK_COLORS, fmtDate, todayStr } from '../lib/rules'
import { btnG, btnSm, Card } from './ui'

export interface FuturaCal { id: string; bloco_numero: number; data_alvo: string; descricao: string }
export interface RecorrenteCal { id: string; bloco_numero: number; descricao: string; dias: number[] }   // dias: 1 = segunda … 7 = domingo
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
const COR = '#4f46b5', COR_REC = '#c9c3ee'
const NOMES_DIA = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
const diaSemana = (iso: string) => { const g = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12)).getUTCDay(); return g === 0 ? 7 : g }

/**
 * Calendário das atividades agendadas (atividades futuras ainda não incorporadas ao To do diário).
 * Os dias com atividade agendada ficam roxos (com a quantidade). As atividades que se repetem na semana também entram: de hoje em diante,
 * todo dia da semana em que elas se repetem fica marcado em lilás claro (ou roxo, se também houver atividade agendada).
 * Clicar no dia lista as atividades dele; as agendadas podem ser removidas ali.
 */
export default function CalendarioAtividades({ futuras, recorrentes = [], blocos, act }: { futuras: FuturaCal[]; recorrentes?: RecorrenteCal[]; blocos: { numero: number; nome: string }[]; act: (f: () => PromiseLike<any>) => void }) {
  const hoje = todayStr()
  const [aberto, setAberto] = useState(false)
  const [mes, setMes] = useState(hoje.slice(0, 7))        // AAAA-MM
  const [sel, setSel] = useState<string | null>(null)

  const porDia = useMemo(() => {
    const m = new Map<string, FuturaCal[]>()
    futuras.forEach((f) => m.set(f.data_alvo, [...(m.get(f.data_alvo) || []), f]))
    return m
  }, [futuras])

  /* atividades de um dia: agendadas + as que se repetem naquele dia da semana (de hoje em diante) */
  const recDo = (d: string) => (d >= hoje ? recorrentes.filter((r) => r.dias.includes(diaSemana(d))) : [])

  const [ano, mm] = mes.split('-').map(Number)
  const primeiro = new Date(Date.UTC(ano, mm - 1, 1, 12))
  const vazios = (primeiro.getUTCDay() + 6) % 7            // segunda = 0
  const diasNoMes = new Date(Date.UTC(ano, mm, 0, 12)).getUTCDate()
  const celulas: (string | null)[] = [...Array(vazios).fill(null), ...Array.from({ length: diasNoMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)]
  const mover = (n: number) => { const d = new Date(Date.UTC(ano, mm - 1 + n, 1, 12)); setMes(d.toISOString().slice(0, 7)); setSel(null) }
  const doMes = futuras.filter((f) => f.data_alvo.startsWith(mes)).length + celulas.reduce((a, d) => a + (d ? recDo(d).length : 0), 0)
  const proxima = futuras.map((f) => f.data_alvo).filter((d) => d >= hoje).sort()[0]
  const nomeBloco = (n: number) => blocos.find((b) => b.numero === n)?.nome || `Bloco ${n}`
  const lista = sel ? porDia.get(sel) || [] : []
  const listaRec = sel ? recDo(sel) : []

  return (
    <Card className="!p-3">
      <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        <span className="text-sm font-semibold text-ink">📅 Calendário de atividades</span>
        <span className="text-xs text-slate-500">
          {[futuras.length ? `${futuras.length} agendada${futuras.length > 1 ? 's' : ''}${proxima ? ` · próxima em ${fmtDate(proxima)}` : ''}` : '', recorrentes.length ? `${recorrentes.length} que se repete${recorrentes.length > 1 ? 'm' : ''}` : ''].filter(Boolean).join(' · ') || 'Nenhuma atividade agendada'} {aberto ? '▾' : '▸'}
        </span>
      </button>
      {aberto && (
        <div className="mt-3 max-w-md">
          <div className="mb-2 flex items-center justify-between">
            <button className={btnG + ' ' + btnSm} onClick={() => mover(-1)} aria-label="Mês anterior">‹</button>
            <span className="text-sm font-semibold capitalize text-ink">{MESES[mm - 1]} de {ano}{doMes ? <span className="ml-2 text-xs font-normal text-slate-500">{doMes} atividade{doMes > 1 ? 's' : ''}</span> : null}</span>
            <button className={btnG + ' ' + btnSm} onClick={() => mover(1)} aria-label="Próximo mês">›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-400">{SEMANA.map((d) => <span key={d}>{d}</span>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {celulas.map((d, i) => {
              if (!d) return <span key={'v' + i} />
              const na = porDia.get(d)?.length || 0, nr = recDo(d).length, n = na + nr, ehHoje = d === hoje, ativo = d === sel
              return (
                <button key={d} type="button" onClick={() => setSel(ativo ? null : d)} aria-label={`${fmtDate(d)}${n ? `, ${n} atividade${n > 1 ? 's' : ''}` : ''}`} aria-pressed={ativo}
                  className={'relative aspect-square rounded-lg text-sm transition ' + (na ? 'font-bold text-white' : nr ? 'font-semibold text-[#3b3486]' : 'text-slate-700 hover:bg-[#f1f2f7]')}
                  style={{ background: na ? COR : nr ? COR_REC : undefined, outline: ehHoje ? '2px solid #0e7490' : ativo ? '2px solid #26294f' : undefined, outlineOffset: ehHoje || ativo ? '1px' : undefined }}>
                  {Number(d.slice(8))}
                  {n > 1 && <span className={'absolute right-0.5 top-0 text-[9px] font-bold leading-none ' + (na ? 'text-white/90' : 'text-[#3b3486]')}>{n}</span>}
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-500"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: COR }} /> dia com atividade agendada · <span className="mr-1 ml-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: COR_REC }} /> só atividades que se repetem · <span className="mr-1 ml-1 inline-block h-2.5 w-2.5 rounded-sm border-2 border-[#0e7490] align-middle" /> hoje</p>
          {sel && (
            <div className="mt-3 rounded-xl border border-[#E4E8F0] bg-[#F7F8FB] p-3">
              <p className="text-xs font-semibold text-ink">{fmtDate(sel)}</p>
              {lista.length === 0 && listaRec.length === 0 ? <p className="mt-1 text-sm text-slate-500">Nada agendado neste dia. Para agendar, use “Atividades futuras” no bloco desejado.</p> : (
                <ul className="mt-1 space-y-1">
                  {lista.map((f) => (
                    <li key={f.id} className="flex items-start gap-2 text-sm">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: BLOCK_COLORS[(f.bloco_numero - 1) % BLOCK_COLORS.length] }} title={nomeBloco(f.bloco_numero)} />
                      <span className="min-w-0 flex-1 break-words">{f.descricao}<span className="ml-1 text-[11px] text-slate-400">{nomeBloco(f.bloco_numero)}</span></span>
                      <button className="text-slate-400 hover:text-red-600" title="Remover atividade agendada" onClick={() => act(() => supabase.from('atividades_futuras').delete().eq('id', f.id))}>×</button>
                    </li>
                  ))}
                  {listaRec.map((r) => (
                    <li key={'r' + r.id} className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 shrink-0 rounded border border-violet-300 bg-violet-50 px-1 text-[10px] text-violet-800" title="Atividade que se repete">↻</span>
                      <span className="min-w-0 flex-1 break-words">{r.descricao}<span className="ml-1 text-[11px] text-slate-400">{nomeBloco(r.bloco_numero)} · repete {r.dias.map((x) => NOMES_DIA[x]).join(', ')}</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
