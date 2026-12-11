import { ReactNode, useMemo } from 'react'
import type { Esc } from '../motor/valores'
import type { Calculada } from '../nativo/base'
import { aplicarFiltros, Filtros, Parametros, TODOS } from '../nativo/painel'
import { analiseDetalhada, Grupo } from '../nativo/analise'
import { dataDe } from '../motor/valores'

/** Análise detalhada nativa do C-SAT Rocco (sem motor de planilha). Usa os mesmos filtros do Painel (novo). */
const COR = { texto: '#1d2230', suave: '#6b7185', roxo: '#4f46b5', verm: '#DC2626', verde: '#16A34A', borda: '#e3e6ee' }
const pct = (v: Esc, d = 1) => (typeof v === 'number' ? (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%' : '')
const num = (v: Esc, d = 0) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '')
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const rotMes = (s: number) => { if (!s) return '–'; const d = dataDe(s); return MES[d.m - 1] + '/' + String(d.y).slice(-2) }

function Barra({ v, max = 1, cor = '#B794F6' }: { v: number | ''; max?: number; cor?: string }) {
  return <div className="h-1.5 w-full rounded-full bg-violet-50"><div className="h-1.5 rounded-full" style={{ width: (typeof v === 'number' ? Math.max(0, Math.min(1, v / max)) * 100 : 0) + '%', background: cor }} /></div>
}
function Secao({ letra, titulo, children, largura }: { letra: string; titulo: string; children: ReactNode; largura?: string }) {
  return (
    <section className={'rounded-2xl border bg-white p-4 ' + (largura ?? '')} style={{ borderColor: COR.borda }}>
      <h2 className="mb-2 text-[14px] font-bold" style={{ color: COR.texto }}><span className="mr-2 rounded-md bg-violet-100 px-1.5 py-0.5 text-[11px] text-violet-800">{letra}</span>{titulo}</h2>
      <div className="overflow-x-auto">{children}</div>
    </section>
  )
}
const Th = ({ children, d }: { children?: ReactNode; d?: boolean }) => <th className={'whitespace-nowrap px-2 py-1.5 text-[11px] font-bold text-slate-600 ' + (d ? 'text-right' : 'text-left')}>{children}</th>
const Td = ({ children, d, cor }: { children?: ReactNode; d?: boolean; cor?: string }) => <td className={'px-2 py-1.5 text-[12px] tabular-nums ' + (d ? 'text-right' : 'text-left')} style={{ color: cor ?? '#334155' }}>{children}</td>

function TabelaGrupos({ G, ant, atual, nota }: { G: Grupo[]; ant: number; atual: number; nota?: string }) {
  if (G.length === 0) return <p className="py-3 text-[12px] text-slate-500">Sem avaliações no recorte.</p>
  return (
    <table className="w-full border-collapse">
      <thead><tr className="border-b border-violet-100"><Th>Grupo</Th><Th d>Aval.</Th><Th d>Positivas</Th><Th d>Negativas</Th><Th d>C-SAT (recorte)</Th><Th d>% Neg.</Th><Th d>Nota méd.</Th><Th d>± (p.p.)</Th><Th d>C-SAT {rotMes(ant)}</Th><Th d>C-SAT {rotMes(atual)}</Th></tr></thead>
      <tbody>
        {G.map((g) => (
          <tr key={g.nome} className="border-b border-slate-100 last:border-0">
            <Td>{g.nome}</Td><Td d>{num(g.aval)}</Td><Td d cor={COR.verde}>{num(g.pos)}</Td><Td d cor={COR.verm}>{num(g.neg)}</Td>
            <Td d><div className="flex items-center justify-end gap-2"><span className="font-semibold" style={{ color: COR.roxo }}>{pct(g.csat)}</span><div className="w-14"><Barra v={g.csat} /></div></div></Td>
            <Td d>{pct(g.pctNeg)}</Td><Td d>{num(g.nota, 2)}</Td><Td d>{typeof g.margem === 'number' ? '± ' + num(g.margem, 1) : g.margem}</Td>
            <Td d>{pct(g.tendAnt)}</Td><Td d>{pct(g.tendAtual)}</Td>
          </tr>
        ))}
      </tbody>
      {nota && <caption className="caption-bottom pt-1 text-left text-[10px] text-slate-500">{nota}</caption>}
    </table>
  )
}

export default function AnaliseNova({ base, calc, params, categorias, termos, filtros, onVoltar }: {
  base: { linha: Record<string, Esc> }[]; calc: Calculada[]; params: Parametros; categorias: { categoria: Esc }[]; termos: Esc[]; filtros: Filtros; onVoltar?: () => void
}) {
  const L = useMemo(() => aplicarFiltros(base, calc, filtros), [base, calc, filtros])
  const R = useMemo(() => analiseDetalhada(L, categorias, termos, params), [L, categorias, termos, params])
  const filtrado = Object.entries(filtros).some(([k, v]) => (k === 'dataIni' || k === 'dataFim' || k === 'clientes' ? v !== null : v !== TODOS))
  return (
    <div className="space-y-4 p-4" style={{ color: COR.texto }}>
      <header>
        <h1 className="text-lg font-bold">Análise detalhada</h1>
        <p className="text-[12px]" style={{ color: COR.suave }}>{filtrado ? 'Recorte aplicado (altere os filtros em Painel (novo)).' : 'Todos os dados (os filtros ficam em Painel (novo)).'} A coluna ± mostra a margem de erro; “n pequeno” aparece abaixo de {params.minAmostra ?? 5} avaliações.</p>
      </header>

      <Secao letra="A" titulo="Distribuição das notas">
        <table className="w-full max-w-xl border-collapse">
          <thead><tr className="border-b border-violet-100"><Th>Nota</Th><Th>Classificação</Th><Th d>Qtd</Th><Th d>% do total</Th><Th d>% acumulado</Th></tr></thead>
          <tbody>
            {R.notas.map((n) => (
              <tr key={n.nota} className="border-b border-slate-100">
                <Td>{n.nota}</Td><Td>{n.nota <= 2 ? 'Negativa' : n.nota === 3 ? 'Neutra' : 'Positiva'}</Td><Td d>{num(n.qtd)}</Td>
                <Td d><div className="flex items-center justify-end gap-2">{pct(n.pct)}<div className="w-20"><Barra v={n.pct} cor={['#EF4444', '#F59E42', '#FACC5C', '#5EDCEB', '#0B7F91'][n.nota - 1]} /></div></div></Td><Td d>{pct(n.acum)}</Td>
              </tr>
            ))}
            <tr className="font-bold"><Td>Total</Td><Td /><Td d>{num(R.total)}</Td><Td d>{R.total === 0 ? '' : '100,0%'}</Td><Td /></tr>
          </tbody>
        </table>
      </Secao>

      <Secao letra="C" titulo="Por site (10 maiores)"><TabelaGrupos G={R.sites} ant={R.mesAnt} atual={R.mesAtual} /></Secao>
      <div className="grid gap-4 xl:grid-cols-2">
        <Secao letra="D" titulo="Por tipo de cliente"><TabelaGrupos G={R.tipos} ant={R.mesAnt} atual={R.mesAtual} /></Secao>
        <Secao letra="E" titulo="Por motivo (campo original da pesquisa)"><TabelaGrupos G={R.motivos} ant={R.mesAnt} atual={R.mesAtual} /></Secao>
      </div>
      <Secao letra="F" titulo="Por operação (cliente) — 20 maiores"><TabelaGrupos G={R.operacoes} ant={R.mesAnt} atual={R.mesAtual} /></Secao>

      <div className="grid gap-4 xl:grid-cols-2">
        <Secao letra="I" titulo="Relação entre categoria do comentário e sentimento">
          <table className="w-full border-collapse">
            <thead><tr className="border-b border-violet-100"><Th>Categoria</Th><Th d>Aval.</Th><Th d>% Positivas</Th><Th d>% Neutras</Th><Th d>% Negativas</Th><Th d>Nota média</Th></tr></thead>
            <tbody>{R.categorias.map((c) => (
              <tr key={c.nome} className="border-b border-slate-100 last:border-0"><Td>{c.nome}</Td><Td d>{num(c.aval)}</Td><Td d cor={COR.verde}>{pct(c.pos)}</Td><Td d>{pct(c.neu)}</Td><Td d cor={COR.verm}>{pct(c.neg)}</Td><Td d>{num(c.nota, 2)}</Td></tr>
            ))}</tbody>
          </table>
        </Secao>
        <Secao letra="J" titulo="Termos mais citados nos comentários">
          {R.termos.length === 0 ? <p className="py-3 text-[12px] text-slate-500">Nenhum termo citado no recorte.</p> : (
            <table className="w-full border-collapse">
              <thead><tr className="border-b border-violet-100"><Th>Termo</Th><Th d>Menções</Th><Th d>% em negativas</Th></tr></thead>
              <tbody>{R.termos.map((t) => (<tr key={t.termo} className="border-b border-slate-100 last:border-0"><Td>{t.termo}</Td><Td d>{num(t.mencoes)}</Td><Td d cor={COR.verm}>{pct(t.pctNeg)}</Td></tr>))}</tbody>
            </table>
          )}
        </Secao>
      </div>
      {onVoltar && <p className="text-[11px] text-slate-500">Versão nova da Análise detalhada: confira com “✓ Conferir cálculo novo”. <button className="underline" onClick={onVoltar}>Voltar à Análise atual</button></p>}
    </div>
  )
}
