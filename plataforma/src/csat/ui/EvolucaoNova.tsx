import { ReactNode, useMemo, useState } from 'react'
import type { Esc } from '../motor/valores'
import type { Calculada } from '../nativo/base'
import { aplicarFiltros, Filtros, Parametros } from '../nativo/painel'
import { diario, evolucao, Periodo } from '../nativo/evolucao'
import { dataDe } from '../motor/valores'

/** Evolução nativa do C-SAT Rocco: semanas, meses e categorias por semana (ignora período e mês; respeita os demais filtros). */
const COR = { texto: '#1d2230', suave: '#6b7185', roxo: '#26294f', verm: '#C62828', verde: '#2E7D32', borda: '#e3e6ee' }
const pct = (v: Esc, d = 1) => (typeof v === 'number' ? (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%' : '')
const num = (v: Esc, d = 0) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '')
const dm = (s: number | '') => { if (s === '') return ''; const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') + '/' + d.y }

/** Mistura linear entre as três cores da escala F8D7DA → FFF4D6 → D4EDDA (0 → 0,6 → 1). */
function corCsat(v: number | ''): string {
  if (v === '') return 'transparent'
  const a = [0xF8, 0xD7, 0xDA], b = [0xFF, 0xF4, 0xD6], c = [0xD4, 0xED, 0xDA]
  const t = Math.max(0, Math.min(1, v)), [x, y, u] = t <= 0.6 ? [a, b, t / 0.6] : [b, c, (t - 0.6) / 0.4]
  return 'rgb(' + x.map((k, i) => Math.round(k + (y[i] - k) * u)).join(',') + ')'
}
const corMapa = (n: number | '', max: number) => (n === '' || max === 0 ? 'transparent' : `rgba(139,92,246,${0.08 + 0.8 * (n / max)})`)

function Combo({ dados }: { dados: (Periodo & { mm7?: number | '' })[] }) {
  const L = dados.filter((p) => p.inicio !== '')
  if (L.length === 0) return <p className="py-6 text-center text-[12px] text-slate-500">Sem dados no recorte.</p>
  const W = 640, H = 250, mE = 44, mD = 44, mT = 14, mB = 34, iw = W - mE - mD, ih = H - mT - mB
  const maxV = Math.max(1, ...L.map((p) => (typeof p.aval === 'number' ? p.aval : 0)))
  const x = (i: number) => mE + (iw * (i + 0.5)) / L.length
  const yp = (v: number) => mT + ih * (1 - v), yv = (v: number) => mT + ih * (1 - v / maxV)
  const linha = (f: (p: Periodo) => number | '') => L.map((p, i) => ({ i, v: f(p) })).filter((q): q is { i: number; v: number } => q.v !== '')
  const caminho = (pts: { i: number; v: number }[]) => pts.map((q, k) => (k ? 'L' : 'M') + x(q.i).toFixed(1) + ',' + yp(q.v).toFixed(1)).join(' ')
  const cs = linha((p) => p.csat), ng = linha((p) => p.pctNeg), mm = linha((p) => (p.mm7 === undefined ? '' : p.mm7))
  const passo = Math.ceil(L.length / 14), denso = L.length > 16   // muitos pontos: rótulo a cada `passo` e sem pontos grandes
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Volume de avaliações, C-SAT e percentual de negativas por período">
      {[0, 0.25, 0.5, 0.75, 1].map((g) => (<g key={g}><line x1={mE} x2={W - mD} y1={yp(g)} y2={yp(g)} stroke="#EEE9F8" /><text x={mE - 6} y={yp(g) + 3} textAnchor="end" fontSize="10" fill="#6b7185">{Math.round(g * 100)}%</text><text x={W - mD + 6} y={yp(g) + 3} fontSize="10" fill="#94A3B8">{Math.round(g * maxV)}</text></g>))}
      {L.map((p, i) => typeof p.aval === 'number' && p.aval > 0 && <rect key={'b' + i} x={x(i) - iw / L.length * 0.3} width={iw / L.length * 0.6} y={yv(p.aval)} height={mT + ih - yv(p.aval)} fill="#C9D3E0" />)}
      {mm.length > 0 && <path d={caminho(mm)} fill="none" stroke="#8B5CF6" strokeWidth="2.5" opacity="0.9" />}
      <path d={caminho(ng)} fill="none" stroke={COR.verm} strokeWidth="2" strokeDasharray="5 4" />
      <path d={caminho(cs)} fill="none" stroke={COR.roxo} strokeWidth="3" />
      {ng.map((q) => <circle key={'n' + q.i} cx={x(q.i)} cy={yp(q.v)} r={denso ? 1.8 : 3} fill={COR.verm} />)}
      {cs.map((q) => <circle key={'c' + q.i} cx={x(q.i)} cy={yp(q.v)} r={denso ? 2.2 : 3.5} fill={COR.roxo}><title>{L[q.i].rotulo}: {pct(q.v)} · {num(L[q.i].aval)} aval.</title></circle>)}
      {L.map((p, i) => i % passo === 0 && <text key={'t' + i} x={x(i)} y={H - 14} textAnchor="middle" fontSize="10" fill="#475569">{p.rotulo}</text>)}
      <g fontSize="10"><rect x={mE} y={H - 10} width="8" height="8" fill="#C9D3E0" /><text x={mE + 12} y={H - 3} fill="#475569">Avaliações</text><line x1={mE + 80} x2={mE + 96} y1={H - 6} y2={H - 6} stroke={COR.roxo} strokeWidth="3" /><text x={mE + 100} y={H - 3} fill="#475569">C-SAT</text><line x1={mE + 140} x2={mE + 156} y1={H - 6} y2={H - 6} stroke={COR.verm} strokeWidth="2" strokeDasharray="4 3" /><text x={mE + 160} y={H - 3} fill="#475569">% Negativas</text></g>
    </svg>
  )
}

function Tabela({ dados, mensal, titulo }: { dados: Periodo[]; mensal?: boolean; titulo?: string }) {
  const linhas = dados.filter((p) => p.inicio !== '')
  const th = 'whitespace-nowrap px-2 py-1.5 text-[11px] font-bold text-slate-600'
  return (
    <table className="w-full border-collapse text-[12px] tabular-nums">
      <thead><tr className="border-b border-violet-100"><th className={th + ' text-left'}>{titulo ?? (mensal ? 'Mês' : 'Semana (início)')}</th>{['Aval.', 'Positivas', 'Neutras', 'Negativas', 'C-SAT', '% Neg.', 'Nota méd.', 'Δ C-SAT', 'Significância'].map((h, i) => <th key={h} className={th + (i === 8 ? ' text-left' : ' text-right')}>{h}</th>)}</tr></thead>
      <tbody>
        {linhas.map((p) => (
          <tr key={String(p.inicio)} className="border-b border-slate-100 last:border-0">
            <td className="px-2 py-1">{mensal ? p.rotulo : dm(p.inicio)}</td><td className="px-2 py-1 text-right">{num(p.aval)}</td><td className="px-2 py-1 text-right" style={{ color: COR.verde }}>{num(p.pos)}</td><td className="px-2 py-1 text-right">{num(p.neu)}</td><td className="px-2 py-1 text-right" style={{ color: COR.verm }}>{num(p.neg)}</td>
            <td className="px-2 py-1 text-right font-semibold" style={{ background: corCsat(p.csat) }}>{pct(p.csat)}</td><td className="px-2 py-1 text-right">{pct(p.pctNeg)}</td><td className="px-2 py-1 text-right">{num(p.nota, 2)}</td>
            <td className="px-2 py-1 text-right font-bold" style={{ color: typeof p.delta === 'number' ? (p.delta < 0 ? COR.verm : p.delta > 0 ? COR.verde : undefined) : undefined }}>{typeof p.delta === 'number' ? (p.delta > 0 ? '+' : '') + num(p.delta, 1) + ' p.p.' : ''}</td>
            <td className="px-2 py-1 text-slate-600">{p.signif}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
const Secao = ({ titulo, sub, children }: { titulo: string; sub?: string; children: ReactNode }) => (
  <section className="rounded-2xl border bg-white p-4" style={{ borderColor: COR.borda }}>
    <h2 className="text-[14px] font-bold" style={{ color: COR.texto }}>{titulo}</h2>{sub && <p className="mb-2 text-[11px]" style={{ color: COR.suave }}>{sub}</p>}
    <div className="overflow-x-auto">{children}</div>
  </section>
)

export default function EvolucaoNova({ base, calc, params, categorias, filtros, onVoltar }: { base: { linha: Record<string, Esc> }[]; calc: Calculada[]; params: Parametros; categorias: { categoria: Esc; tipo: Esc }[]; filtros: Filtros; onVoltar?: () => void }) {
  const R = useMemo(() => evolucao(aplicarFiltros(base, calc, filtros), categorias, params), [base, calc, filtros, categorias, params])
  const t = R.tendencia, maxCat = Math.max(0, ...R.categorias.flatMap((c) => c.semanas.map((s) => (typeof s === 'number' ? s : 0))))
  const ton = t.classificacao.startsWith('tendência de MELHORA') ? '#ECFDF5' : t.classificacao.startsWith('tendência de PIORA') ? '#FEF2F2' : '#F8FAFC'
  const cabs = R.semanasCab
  const [nDias, setNDias] = useState(30)
  const D = useMemo(() => diario(aplicarFiltros(base, calc, filtros), nDias), [base, calc, filtros, nDias])
  const diasComResp = D.filter((d) => typeof d.aval === 'number' && d.aval > 0).length
  return (
    <div className="space-y-4 p-4" style={{ color: COR.texto }}>
      <header><h1 className="text-lg font-bold">Evolução e tendências</h1><p className="text-[12px]" style={{ color: COR.suave }}>Esta aba ignora os filtros de período e de mês (para sempre mostrar o histórico) e respeita os demais filtros do Painel.</p></header>
      <Secao titulo="Leitura de tendência">
        <div className="grid gap-3 md:grid-cols-[repeat(3,minmax(0,1fr))]">
          <div className="rounded-xl border p-3" style={{ borderColor: COR.borda }}><div className="text-[11px] font-bold text-slate-600">Semanas com amostra adequada</div><div className="text-2xl font-bold">{num(t.validas)}</div></div>
          <div className="rounded-xl border p-3" style={{ borderColor: COR.borda }}><div className="text-[11px] font-bold text-slate-600">Inclinação (p.p./semana)</div><div className="text-2xl font-bold">{num(t.inclinacao, 1)}</div></div>
          <div className="rounded-xl border p-3" style={{ borderColor: COR.borda }}><div className="text-[11px] font-bold text-slate-600">R² da tendência</div><div className="text-2xl font-bold">{num(t.r2, 2)}</div></div>
        </div>
        <p className="mt-3 rounded-lg p-3 text-[13px] font-semibold" style={{ background: ton }}>{t.classificacao.charAt(0).toUpperCase() + t.classificacao.slice(1)}</p>
        <p className="mt-2 text-[11px] text-slate-500">A tendência só é afirmada com o mínimo de semanas válidas, inclinação acima do limite e R² ≥ 0,5. As comparações usam teste de duas proporções.</p>
      </Secao>
      <Secao titulo="Evolução diária" sub="Último dia com resposta e os dias anteriores. Barras = avaliações do dia · linha roxa = C-SAT do dia · lilás = média móvel de 7 dias (some as respostas da semana, suaviza dias com poucas avaliações) · tracejada = % de negativas. Dias sem resposta ficam sem ponto.">
        <div className="mb-2 flex items-center gap-2 text-[12px]"><span className="text-slate-600">Período:</span>
          {[14, 30, 60, 90].map((n) => <button key={n} onClick={() => setNDias(n)} aria-pressed={nDias === n} className={'rounded-lg border px-2.5 py-1 font-medium ' + (nDias === n ? 'border-[#26294f] bg-[#26294f] text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>{n} dias</button>)}
          <span className="ml-auto text-slate-500">{diasComResp} dia(s) com resposta</span></div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><div className="max-h-[22rem] overflow-y-auto"><Tabela dados={[...D].reverse()} titulo="Dia" /></div><Combo dados={D} /></div>
      </Secao>
      <Secao titulo="Evolução semanal" sub="Últimas 12 semanas"><div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><Tabela dados={R.semanas} /><Combo dados={R.semanas} /></div></Secao>
      <Secao titulo="Evolução mensal" sub="Últimos 12 meses"><div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><Tabela dados={R.meses} mensal /><Combo dados={R.meses} /></div></Secao>
      <Secao titulo="Evolução dos motivos: avaliações por categoria e semana" sub="Todas as notas. Δ participação = variação da fatia da categoria no total da semana (p.p.); ▲/▼ exige ao menos 5 p.p. de variação e 5 ocorrências somadas.">
        {R.categorias.length === 0 ? <p className="py-3 text-[12px] text-slate-500">Sem categorias cadastradas.</p> : (
          <table className="w-full border-collapse text-[11px] tabular-nums">
            <thead><tr className="border-b border-violet-100"><th className="px-2 py-1 text-left font-bold text-slate-600">Categoria</th>{cabs.map((c, i) => c !== '' && <th key={i} className="px-1 py-1 text-right font-bold text-slate-600">{dm(c).slice(0, 5)}</th>)}<th className="px-2 py-1 text-right font-bold text-slate-600">Última sem.</th><th className="px-2 py-1 text-right font-bold text-slate-600">Anterior</th><th className="px-2 py-1 text-right font-bold text-slate-600">Δ qtd</th><th className="px-2 py-1 text-right font-bold text-slate-600">Δ particip.</th><th className="px-2 py-1 text-left font-bold text-slate-600">Sinal</th></tr></thead>
            <tbody>{R.categorias.map((c) => {
              const ruim = (c.sinal.startsWith('▲') && c.tipo !== 'Elogio') || (c.sinal.startsWith('▼') && c.tipo === 'Elogio')
              const bom = (c.sinal.startsWith('▼') && c.tipo !== 'Elogio') || (c.sinal.startsWith('▲') && c.tipo === 'Elogio')
              return (
                <tr key={c.nome} className="border-b border-slate-100 last:border-0">
                  <td className="whitespace-nowrap px-2 py-1">{c.nome}</td>
                  {c.semanas.map((s, i) => cabs[i] !== '' && <td key={i} className="px-1 py-1 text-right" style={{ background: corMapa(s, maxCat) }}>{num(s)}</td>)}
                  <td className="px-2 py-1 text-right">{num(c.ultima)}</td><td className="px-2 py-1 text-right">{num(c.anterior)}</td><td className="px-2 py-1 text-right">{typeof c.dQtd === 'number' ? (c.dQtd > 0 ? '+' : '') + num(c.dQtd) : ''}</td>
                  <td className="px-2 py-1 text-right">{typeof c.dPart === 'number' ? (c.dPart > 0 ? '+' : '') + num(c.dPart, 1) : ''}</td>
                  <td className="whitespace-nowrap px-2 py-1 font-bold" style={{ color: ruim ? COR.verm : bom ? COR.verde : '#475569' }}>{c.sinal}</td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
      </Secao>
      {onVoltar && <p className="text-[11px] text-slate-500">Versão nova da Evolução: confira com “✓ Conferir cálculo novo”. <button className="underline" onClick={onVoltar}>Voltar à Evolução atual</button></p>}
    </div>
  )
}
