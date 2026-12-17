import { useMemo, useState } from 'react'
import type { CsatRes, Resumo } from './Cockpit'
import { C } from '../lib/cockpitUi'
import { Card, Empty, inp } from '../components/ui'

/**
 * Ranking de analistas (somente perfil "analista" — guardiões ficam de fora).
 * Nota de 0 a 100 = média ponderada de indicadores normalizados entre piso (0 pontos) e meta (100 pontos).
 * Padrão: meta = média atual da equipe e piso = metade da meta; ambos, os pesos e as amostras mínimas são editáveis (ficam salvos neste navegador).
 * Indicador sem amostra suficiente sai da conta do analista e o peso é redistribuído entre os demais, mas só se os indicadores medidos
 * cobrirem a cobertura mínima dos pesos (padrão 75%); abaixo disso o analista fica "sem nota" (dados insuficientes) e não entra na posição.
 */
type Ind = { k: string; nome: string; dica: string; peso: number; min: number; minRot: string }
const INDS: Ind[] = [
  { k: 'csat', nome: 'C-SAT positivo da carteira', dica: 'Notas 4 e 5 ÷ avaliações dos clientes da carteira no período.', peso: 50, min: 10, minRot: 'avaliações mín.' },
  { k: 'prazo', nome: 'Atividades no prazo', dica: '(Atividades com data-alvo no período − ainda abertas e vencidas) ÷ atividades com data-alvo no período (canceladas fora).', peso: 20, min: 5, minRot: 'atividades mín.' },
  { k: 'chamados', nome: 'Chamados da carteira no prazo', dica: '1 − chamados fora do prazo ÷ chamados da carteira no período.', peso: 15, min: 5, minRot: 'chamados mín.' },
  { k: 'jornada', nome: 'Jornada registrada', dica: 'Dias úteis com jornada registrada ÷ dias úteis do período.', peso: 15, min: 3, minRot: 'dias úteis mín.' },
]
type Cfg = { cobMin: number; peso: Record<string, number>; meta: Record<string, number | null>; piso: Record<string, number | null>; min: Record<string, number> }
const CHAVE = 'ranking_analistas_cfg_v2'
const padrao = (): Cfg => ({ cobMin: 75, peso: Object.fromEntries(INDS.map((i) => [i.k, i.peso])), meta: Object.fromEntries(INDS.map((i) => [i.k, null])), piso: Object.fromEntries(INDS.map((i) => [i.k, null])), min: Object.fromEntries(INDS.map((i) => [i.k, i.min])) })
const ler = (): Cfg => { try { const s = localStorage.getItem(CHAVE); return s ? { ...padrao(), ...JSON.parse(s) } : padrao() } catch { return padrao() } }
const gravar = (c: Cfg) => { try { localStorage.setItem(CHAVE, JSON.stringify(c)) } catch { /* sem armazenamento */ } }

const r1 = (v: number) => Math.round(v * 10) / 10
const fp = (v: number | null) => (v === null ? '—' : String(r1(v)).replace('.', ',') + '%')

export default function CockpitRanking({ resumo, csat }: { resumo: Resumo[]; csat: CsatRes | null }) {
  const [cfg, setCfg] = useState<Cfg>(ler)
  const salvar = (c: Cfg) => { setCfg(c); gravar(c) }

  /* valor bruto (%) e amostra de cada indicador, por analista */
  const dados = useMemo(() => {
    const analistas = resumo.filter((r) => r.perfil === 'analista')
    const cs = new Map<string, { n: number; prom: number }>()
    ;(csat?.clientes || []).forEach((c) => { if (c.analista_id) { const a = cs.get(c.analista_id) || { n: 0, prom: 0 }; a.n += c.n; a.prom += c.prom; cs.set(c.analista_id, a) } })
    return analistas.map((r) => {
      const c = cs.get(r.id) || { n: 0, prom: 0 }
      const v: Record<string, { valor: number | null; n: number }> = {
        csat: { valor: c.n ? (c.prom / c.n) * 100 : null, n: c.n },
        prazo: { valor: r.ativ_prazo ? Math.max(0, ((r.ativ_prazo - r.ativ_perdidas) / r.ativ_prazo) * 100) : null, n: r.ativ_prazo },
        chamados: { valor: r.chamados_carteira_periodo ? (1 - r.chamados_carteira_fora / r.chamados_carteira_periodo) * 100 : null, n: r.chamados_carteira_periodo },
        jornada: { valor: r.dias_uteis ? Math.min(100, (r.dias_com_jornada / r.dias_uteis) * 100) : null, n: r.dias_uteis },
      }
      INDS.forEach((i) => { if (v[i.k].n < cfg.min[i.k]) v[i.k].valor = null })
      return { r, v }
    })
  }, [resumo, csat, cfg.min])

  /* média da equipe (só valores com amostra) → meta e piso padrão */
  const media = useMemo(() => Object.fromEntries(INDS.map((i) => {
    const xs = dados.map((d) => d.v[i.k].valor).filter((x): x is number => x !== null)
    return [i.k, xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null]
  })) as Record<string, number | null>, [dados])
  const meta = (k: string) => cfg.meta[k] ?? (media[k] === null ? null : r1(media[k]!))
  const piso = (k: string) => cfg.piso[k] ?? (meta(k) === null ? null : r1(meta(k)! / 2))

  const pontos = (k: string, v: number | null) => {
    const m = meta(k), p = piso(k)
    if (v === null || m === null || p === null) return null
    if (m <= p) return v >= m ? 100 : 0
    return Math.max(0, Math.min(1, (v - p) / (m - p))) * 100
  }

  const ranking = useMemo(() => {
    const lin = dados.map((d) => {
      const pts: Record<string, number | null> = Object.fromEntries(INDS.map((i) => [i.k, pontos(i.k, d.v[i.k].valor)]))
      const usados = INDS.filter((i) => pts[i.k] !== null && cfg.peso[i.k] > 0)
      const soma = usados.reduce((a, i) => a + cfg.peso[i.k], 0)
      const nota = soma > 0 ? usados.reduce((a, i) => a + pts[i.k]! * cfg.peso[i.k], 0) / soma : null
      const cobertura = INDS.reduce((a, i) => a + cfg.peso[i.k], 0) ? soma / INDS.reduce((a, i) => a + cfg.peso[i.k], 0) : 0
      const nota2 = nota !== null && cobertura * 100 + 1e-9 >= cfg.cobMin ? nota : null
      return { ...d, pts, nota: nota2, notaBruta: nota, cobertura }
    })
    return lin.sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || a.r.nome.localeCompare(b.r.nome))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, cfg, media])

  const medidos = ranking.filter((l) => l.nota !== null)
  const somaPesos = INDS.reduce((a, i) => a + (cfg.peso[i.k] || 0), 0)
  const setPeso = (k: string, v: number) => salvar({ ...cfg, peso: { ...cfg.peso, [k]: Math.max(0, v || 0) } })
  const setLim = (t: 'meta' | 'piso', k: string, s: string) => salvar({ ...cfg, [t]: { ...cfg[t], [k]: s.trim() === '' ? null : Math.max(0, Math.min(100, +s.replace(',', '.') || 0)) } })
  const setCob = (v: number) => salvar({ ...cfg, cobMin: Math.max(0, Math.min(100, v || 0)) })
  const setMin = (k: string, v: number) => salvar({ ...cfg, min: { ...cfg.min, [k]: Math.max(0, v || 0) } })
  const corNota = (n: number | null) => (n === null ? '#94a3b8' : n >= 80 ? '#16a34a' : n >= 50 ? '#d97706' : '#dc2626')

  if (!dados.length) return <Empty>Sem analistas no período.</Empty>
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-base font-bold" style={{ color: C.navy }}>Ranking de analistas</h2>
        <p className="mt-1 text-sm text-slate-500">Nota de 0 a 100 no período selecionado. Cada indicador vale 0 no piso e 100 na meta; a nota é a média ponderada. Guardiões não entram. Quem tem menos de {cfg.cobMin}% dos pesos medidos fica “sem nota” (dados insuficientes). Por padrão a meta é a média atual da equipe, então quem está na média ou acima do indicador fecha 100 nele.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-linha text-left text-xs text-slate-500">
              <th className="py-2 pr-2">#</th><th className="pr-2">Analista</th><th className="pr-2 text-right">Nota</th>
              {INDS.map((i) => <th key={i.k} className="px-2 text-right font-medium" title={i.dica}>{i.nome}</th>)}
            </tr></thead>
            <tbody>
              {ranking.map((l, pos) => (
                <tr key={l.r.id} className="border-b border-linha/60">
                  <td className="py-2 pr-2 tabular-nums text-slate-500">{l.nota === null ? '—' : pos + 1}</td>
                  <td className="pr-2 font-medium" style={{ color: C.navy }}>{l.r.nome}{l.cobertura < 1 && <span className={'ml-2 text-[11px] font-normal ' + (l.nota === null ? 'text-red-600' : 'text-amber-600')} title={l.nota === null ? `Só ${Math.round(l.cobertura * 100)}% dos pesos tinham dados; o mínimo para gerar nota é ${cfg.cobMin}%.` : 'Algum indicador ficou sem amostra mínima e saiu da conta; o peso foi redistribuído.'}>{Math.round(l.cobertura * 100)}% dos pesos</span>}</td>
                  <td className="pr-2 text-right text-base font-bold tabular-nums" style={{ color: corNota(l.nota) }}>{l.nota === null ? <span className="text-xs font-normal" title="Dados insuficientes para gerar nota">sem nota</span> : Math.round(l.nota)}</td>
                  {INDS.map((i) => (
                    <td key={i.k} className="px-2 text-right tabular-nums" title={`${l.v[i.k].n} ${i.minRot.replace(' mín.', '')} no período`}>
                      {fp(l.v[i.k].valor)}<span className="block text-[11px] text-slate-400">{l.pts[i.k] === null ? 'sem amostra' : Math.round(l.pts[i.k]!) + ' pts'}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h3 className="text-sm font-bold" style={{ color: C.navy }}>Parâmetros do modelo <span className="font-normal text-slate-500">· ficam salvos neste navegador</span></h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-linha text-left text-xs text-slate-500">
              <th className="py-2 pr-2">Indicador</th><th className="px-2">Peso (%)</th><th className="px-2">Meta (100 pts)</th><th className="px-2">Piso (0 pts)</th><th className="px-2">Amostra mínima</th><th className="px-2 text-right">Média da equipe</th>
            </tr></thead>
            <tbody>
              {INDS.map((i) => (
                <tr key={i.k} className="border-b border-linha/60">
                  <td className="py-2 pr-2" title={i.dica}>{i.nome}</td>
                  <td className="px-2"><input className={inp + ' !w-20'} type="number" min={0} value={cfg.peso[i.k]} onChange={(e) => setPeso(i.k, +e.target.value)} /></td>
                  <td className="px-2"><input className={inp + ' !w-24'} inputMode="decimal" placeholder={media[i.k] === null ? '—' : String(r1(media[i.k]!))} value={cfg.meta[i.k] ?? ''} onChange={(e) => setLim('meta', i.k, e.target.value)} /></td>
                  <td className="px-2"><input className={inp + ' !w-24'} inputMode="decimal" placeholder={meta(i.k) === null ? '—' : String(r1(meta(i.k)! / 2))} value={cfg.piso[i.k] ?? ''} onChange={(e) => setLim('piso', i.k, e.target.value)} /></td>
                  <td className="px-2"><span className="inline-flex items-center gap-1"><input className={inp + ' !w-16'} type="number" min={0} value={cfg.min[i.k]} onChange={(e) => setMin(i.k, +e.target.value)} /><span className="text-[11px] text-slate-400">{i.minRot.replace(' mín.', '')}</span></span></td>
                  <td className="px-2 text-right tabular-nums">{fp(media[i.k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><label htmlFor="cobmin" className="text-slate-700">Cobertura mínima para ter nota (% dos pesos medidos)</label>
          <input id="cobmin" className={inp + ' !w-20'} type="number" min={0} max={100} value={cfg.cobMin} onChange={(e) => setCob(+e.target.value)} />
          <span className="text-xs text-slate-500">{medidos.length} de {ranking.length} analistas com nota</span></div>
        <p className="mt-2 text-xs text-slate-500">Soma dos pesos: <b style={{ color: somaPesos === 100 ? '#16a34a' : '#d97706' }}>{somaPesos}</b>{somaPesos !== 100 && ' (a nota usa os pesos proporcionalmente, mesmo que não somem 100)'} · campos de meta e piso em branco usam o padrão (valor em cinza). </p>
        <button className="mt-2 text-xs text-slate-500 underline" onClick={() => salvar(padrao())}>Voltar ao padrão</button>
      </Card>
    </div>
  )
}
