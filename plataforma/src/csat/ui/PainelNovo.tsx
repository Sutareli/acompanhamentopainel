import { useMemo, useState } from 'react'
import type { Esc } from '../motor/valores'
import type { Calculada } from '../nativo/base'
import { Evolucao, Motivos, Notas } from './GraficosNovos'
import { aplicarFiltros, Filtros, FILTROS_VAZIOS, painelA, painelB, PainelB, Parametros, PERFIL_EXECUTIVA, PERFIL_PERFORMANCE, TODOS } from '../nativo/painel'
import { serialDe, dataDe } from '../motor/valores'

/** Painel nativo do C-SAT Rocco (sem motor de planilha) — Bloco A: filtros, cartões por perfil e destaques. */
const COR = { texto: '#1E1B3A', suave: '#6B6785', teal: '#0E9FB5', roxo: '#6A2FC9', verde: '#16A34A', verm: '#DC2626', borda: '#E6E1F2' }
const num = (v: Esc, d = 0) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : String(v ?? ''))
const pct = (v: Esc) => (typeof v === 'number' ? (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : String(v ?? ''))
const dmy = (s: number) => { const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') + '/' + d.y }
const isoParaSerial = (iso: string) => (iso ? serialDe(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10)) : null)
const serialParaIso = (s: number | null) => { if (s === null) return ''; const d = dataDe(s); return d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0') }
const dmy2 = (s: number) => { const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') }
const unicos = (a: string[]) => [...new Set(a.filter((x) => x !== ''))]
const ptSort = (a: string[]) => [...a].sort((x, y) => x.localeCompare(y, 'pt-BR'))

type Bloco = Record<number, Esc>

function Cartao({ rotulo, icone, valor, cor, deltas, apoio }: { rotulo: string; icone: string; valor: string; cor: string; deltas: [Esc, string][]; apoio?: string }) {
  const d = deltas.find(([t]) => t !== '' && t !== null)
  return (
    <div className="rounded-xl border bg-white p-3 shadow-sm" style={{ borderColor: COR.borda }}>
      <div className="text-[11px] font-bold text-slate-700">{rotulo}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-[28px] font-bold leading-tight tabular-nums" style={{ color: cor }}>{valor}</span>
        <span className="text-xl" aria-hidden>{icone}</span>
      </div>
      <div className="mt-1 min-h-[1rem] text-[10px] font-bold" style={{ color: d ? d[1] : COR.suave }}>{d ? String(d[0]) : ''}</div>
      {apoio && <div className="text-[10px]" style={{ color: COR.suave }}>{apoio}</div>}
    </div>
  )
}
function Quadro({ titulo, sub, children }: { titulo: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-white p-3" style={{ borderColor: COR.borda }}>
      <h3 className="text-[13px] font-bold" style={{ color: COR.texto }}>{titulo}</h3>
      <p className="mb-1 text-[11px]" style={{ color: COR.suave }}>{sub}</p>
      {children}
    </div>
  )
}
function Perfil({ titulo, icone, cor, fundo, R, r0, B, tipo }: { titulo: string; icone: string; cor: string; fundo: string; R: Bloco; r0: number; B: PainelB; tipo: 'performance' | 'executiva' }) {
  const g = (i: number) => R[r0 + i]
  const trio = (i: number): [Esc, string][] => [[g(i), COR.verde], [g(i + 1), COR.verm], [g(i + 2), COR.suave]]
  return (
    <section className="rounded-2xl border p-4" style={{ background: fundo, borderColor: '#E3DCF2' }} aria-label={titulo}>
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold" style={{ color: cor }}><span className="text-2xl" aria-hidden>{icone}</span>{titulo}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
        <Cartao rotulo="Total de respostas" icone="📊" valor={num(g(0))} cor={COR.texto} deltas={trio(27)} />
        <Cartao rotulo="C-SAT" icone="⭐" valor={pct(g(4))} cor={COR.teal} deltas={trio(30)} />
        <Cartao rotulo="Nota média (1–5)" icone="📝" valor={num(g(6), 2)} cor={COR.texto} deltas={trio(33)} />
        <Cartao rotulo="% Negativas" icone="⚠️" valor={pct(g(5))} cor={COR.verm} deltas={trio(36)} />
        <Cartao rotulo="Respondentes únicos" icone="👥" valor={num(g(7))} cor={COR.teal} deltas={[]} apoio={String(g(39) ?? '')} />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <Quadro titulo="Distribuição das notas" sub="% das respostas por nota"><Notas valores={B.notas[tipo]} /></Quadro>
        <Quadro titulo="Satisfação por motivo avaliado" sub="C-SAT por aspecto escolhido na pesquisa"><Motivos nomes={B.motivos.nomes} valores={B.motivos[tipo]} cor={tipo === 'performance' ? '#5EDCEB' : '#B794F6'} /></Quadro>
        <Quadro titulo="Evolução da satisfação" sub={B.legendas[tipo]}><Evolucao semanas={B.semanas} valores={B.evolucao[tipo]} cor={cor} /></Quadro>
      </div>
      <div className="mt-3 rounded-xl border bg-white p-3" style={{ borderColor: COR.borda }}>
        <h3 className="mb-2 text-[13px] font-bold" style={{ color: COR.texto }}>Principais destaques (comentários)</h3>
        <div className="grid gap-2 md:grid-cols-3">
          {([['😊', '#F0FDF4', 40], ['😐', '#FFFBEB', 41], ['☹️', '#FEF2F2', 42]] as [string, string, number][]).map(([e, f, i]) => (
            <div key={i} className="flex items-start gap-2 rounded-lg p-2.5 text-[12px]" style={{ background: f, color: '#334155' }}><span className="text-xl" aria-hidden>{e}</span><span>{String(g(i) ?? '')}</span></div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function PainelNovo({ base, calc, params, onVoltar }: { base: { linha: Record<string, Esc> }[]; calc: Calculada[]; params: Parametros; onVoltar?: () => void }) {
  const [F, setF] = useState<Filtros>(FILTROS_VAZIOS)
  const L = useMemo(() => aplicarFiltros(base, calc, F), [base, calc, F])
  const A = useMemo(() => painelA(L, params), [L, params])
  const B = useMemo(() => painelB(L, A, dmy2), [L, A])
  const lista = useMemo(() => {
    const val = (k: string) => ptSort(unicos(calc.map((c) => String(c[k] ?? ''))))
    const meses = [...new Map(calc.filter((c) => c['Mes_Label'] !== '').map((c) => [String(c['Mes_Label']), c['Mes_Inicio'] as number])).entries()].sort((a, b) => a[1] - b[1]).map((x) => x[0])
    return { meses, perfil: val('Perfil'), site: val('NomeSite'), cliente: val('Cliente'), emp: val('EMP'), superv: val('Supervisor'), motivo: ptSort(unicos(base.map((b) => String(b.linha['Motivo'] ?? '')))), categoria: unicos(calc.map((c) => String(c['Categoria'] ?? ''))) }
  }, [base, calc])
  const validas = calc.filter((c) => c['Valido'] === 1).length
  const dup = calc.filter((c) => String(c['Status_Registro']).startsWith('Duplicado')).length, inv = calc.filter((c) => String(c['Status_Registro']).startsWith('Inválido')).length
  const datas = L.filter((l) => l.analise).map((l) => l.c['Data'] as number)
  const periodo = datas.length ? `${dmy(Math.min(...datas))}  –  ${dmy(Math.max(...datas))}` : 'sem dados no recorte'
  const sel = (rot: string, k: keyof Filtros, ops: string[]) => (
    <label className="flex flex-col gap-0.5 text-[10px] font-bold text-slate-500">{rot}
      <select className="rounded-md border border-violet-200 bg-white px-2 py-1 text-xs font-normal text-slate-800" value={F[k] as string} onChange={(e) => setF({ ...F, [k]: e.target.value })}>
        <option>{TODOS}</option>{ops.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  )
  const dt = (rot: string, k: 'dataIni' | 'dataFim') => (
    <label className="flex flex-col gap-0.5 text-[10px] font-bold text-slate-500">{rot}
      <input type="date" value={serialParaIso(F[k])} className="rounded-md border border-violet-200 bg-white px-2 py-1 text-xs font-normal text-slate-800" onChange={(e) => setF({ ...F, [k]: isoParaSerial(e.target.value) })} />
    </label>
  )
  const filtrado = JSON.stringify(F) !== JSON.stringify(FILTROS_VAZIOS)
  return (
    <div className="h-full overflow-auto bg-[#FBFAFE] p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div><h1 className="text-xl font-bold" style={{ color: COR.roxo }}>C-SAT Rocco</h1>
          <p className="text-xs text-slate-500">Visão consolidada das respostas dos usuários · Performance = operadores · Executiva = gestores · C-SAT = (notas 4 + 5) ÷ total de respostas</p></div>
        <div className="text-right text-[11px] text-slate-500"><div className="font-semibold">📅  {periodo}</div><div>Base: {validas} válidas · {dup} duplicadas e {inv} inválidas ignoradas</div></div>
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border bg-white p-3" style={{ borderColor: COR.borda }}>
        {dt('DATA INICIAL', 'dataIni')}{dt('DATA FINAL', 'dataFim')}
        {sel('MÊS', 'mes', lista.meses)}{sel('PERFIL', 'perfil', lista.perfil)}{sel('SITE', 'site', lista.site)}{sel('OPERAÇÃO', 'cliente', lista.cliente)}{sel('EMPRESA', 'emp', lista.emp)}
        {sel('NOTA', 'nota', ['1', '2', '3', '4', '5'])}{sel('SUPERVISOR', 'superv', lista.superv)}{sel('MOTIVO', 'motivo', lista.motivo)}{sel('CATEGORIA DO COMENTÁRIO', 'categoria', lista.categoria)}{sel('SENTIMENTO', 'sentimento', ['Positiva', 'Neutra', 'Negativa'])}
        {filtrado && <button className="rounded-md border border-violet-200 px-2 py-1 text-xs text-violet-800 hover:bg-violet-50" onClick={() => setF(FILTROS_VAZIOS)}>Limpar filtros</button>}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Perfil titulo="PERFORMANCE" icone="🎧" cor={COR.teal} fundo="#E9FAFC" R={A.performance} r0={3} B={B} tipo="performance" />
        <Perfil titulo="EXECUTIVA" icone="👔" cor={COR.roxo} fundo="#F3EDFD" R={A.executiva} r0={47} B={B} tipo="executiva" />
      </div>
      <p className="mt-4 text-[11px] text-slate-500">Versão nova em construção: faltam o Pareto e o comparativo mês × mês. {onVoltar && <button className="underline" onClick={onVoltar}>Voltar ao Painel atual</button>}</p>
    </div>
  )
}
