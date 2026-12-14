import { ReactNode, useEffect, useMemo, useState } from 'react'
import type { Esc } from '../motor/valores'
import type { Calculada } from '../nativo/base'
import { BarrasMesMes, ColunasMesMes, Evolucao, LinhasMeses, Motivos, Notas, Pareto } from './GraficosNovos'
import { aplicarFiltros, Filtros, FILTROS_VAZIOS, painelA, painelB, painelC, PainelB, Parametros, BASES_PARETO, OPCOES_PARETO_PADRAO, OpcoesPareto, PERFIL_EXECUTIVA, PERFIL_PERFORMANCE, TODOS } from '../nativo/painel'
import { serialDe, dataDe } from '../motor/valores'

/** Painel nativo do C-SAT Rocco (sem motor de planilha) — Bloco A: filtros, cartões por perfil e destaques. */
const COR = { texto: '#1d2230', suave: '#6b7185', teal: '#0e7c86', roxo: '#4f46b5', verde: '#1f7a4d', verm: '#c2410c', borda: '#e3e6ee' }
const num = (v: Esc, d = 0) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : String(v ?? ''))
const pct = (v: Esc) => (typeof v === 'number' ? (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : String(v ?? ''))
const dmy = (s: number) => { const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') + '/' + d.y }
const isoParaSerial = (iso: string) => (iso ? serialDe(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10)) : null)
const serialParaIso = (s: number | null) => { if (s === null) return ''; const d = dataDe(s); return d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0') }
/** Campo de data que aceita digitar o ano: enquanto o ano está incompleto (ex.: "0002", "0020") o valor fica só no campo e o filtro não é alterado. */
function CampoData({ iso, className, onCommit }: { iso: string; className: string; onCommit: (iso: string) => void }) {
  const [local, setLocal] = useState(iso)
  useEffect(() => { setLocal(iso) }, [iso])
  return <input type="date" value={local} className={className} min="2000-01-01" max="2099-12-31" onChange={(e) => {
    const v = e.target.value; setLocal(v)
    if (v === '') onCommit('')
    else if (+v.slice(0, 4) >= 2000 && +v.slice(0, 4) <= 2099) onCommit(v)
  }} />
}
const dmy2 = (s: number) => { const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') }
const unicos = (a: string[]) => [...new Set(a.filter((x) => x !== ''))]
const ptSort = (a: string[]) => [...a].sort((x, y) => x.localeCompare(y, 'pt-BR'))


type Bloco = Record<number, Esc>
type Tipo = 'performance' | 'executiva'

/** Filtro inicial do painel: abre sempre em Performance. */
export const FILTROS_INICIAIS: Filtros = { ...FILTROS_VAZIOS, perfil: PERFIL_PERFORMANCE }
const PERFIS: { k: Tipo; valor: string; nome: string; quem: string; cor: string }[] = [
  { k: 'performance', valor: PERFIL_PERFORMANCE, nome: 'Performance', quem: 'operadores', cor: COR.teal },
  { k: 'executiva', valor: PERFIL_EXECUTIVA, nome: 'Executiva', quem: 'gestores', cor: COR.roxo },
]

/** Variação semanal do C-SAT: o motor devolve "▲ 4,9 p.p. · não conclusivo"; aqui separamos o número do veredito. */
const VEREDITO: Record<string, { rotulo: string; ajuda: string; cor: string; fundo: string }> = {
  'significativo': { rotulo: 'Mudança confirmada', ajuda: 'A diferença para a semana anterior é grande o bastante, para o número de respostas, para não ser obra do acaso (teste estatístico com 95% de confiança).', cor: '#1d2230', fundo: '#eef0f4' },
  'não conclusivo': { rotulo: 'Pode ser oscilação', ajuda: 'O C-SAT mudou, mas com o número de respostas das duas semanas essa diferença ainda pode ser variação normal. Não dá para afirmar que houve melhora ou piora real (teste estatístico com 95% de confiança).', cor: '#8a6d1d', fundo: '#fbf4e2' },
  'amostra pequena': { rotulo: 'Poucas respostas', ajuda: 'Uma das duas semanas teve menos respostas que o mínimo definido em Regras, então a comparação não é confiável.', cor: '#6b7185', fundo: '#f1f2f6' },
}
function Delta({ texto, cor }: { texto: string; cor: string }) {
  if (!texto) return <div className="min-h-[22px]" />
  const [num, ver] = texto.split(' · ')
  const v = ver ? VEREDITO[ver.trim()] : undefined
  const semAnt = num.includes('sem semana anterior')
  const seta = num.trim().charAt(0), resto = num.replace(/^[▲▼●]\s*/, '')
  return (
    <div className="flex min-h-[22px] flex-wrap items-center gap-1.5 text-[12px]">
      <span className="font-semibold tabular-nums" style={{ color: semAnt ? COR.suave : cor }}>{seta === '▲' ? '↑ ' : seta === '▼' ? '↓ ' : ''}{resto}{v ? ' vs semana anterior' : ''}</span>
      {v && <span title={v.ajuda} className="cursor-help rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ color: v.cor, background: v.fundo }}>{v.rotulo}</span>}
    </div>
  )
}
function Cartao({ rotulo, valor, destaque, deltas, apoio }: { rotulo: string; valor: string; destaque?: boolean; deltas: [Esc, string][]; apoio?: string }) {
  const d = deltas.find(([t]) => t !== '' && t !== null)
  return (
    <div className={'cs-cartao rounded-2xl border p-4 ' + (destaque ? 'border-transparent bg-[#171a30] text-white' : 'border-[#e3e6ee] bg-white')}>
      <div className={'text-[11px] font-semibold uppercase tracking-[0.08em] ' + (destaque ? 'text-white/60' : 'text-slate-500')}>{rotulo}</div>
      <div className={'mt-1.5 text-[34px] font-semibold leading-none tracking-tight tabular-nums ' + (destaque ? 'text-white' : 'text-ink')}>{valor}</div>
      <div className="mt-2.5">{d ? <Delta texto={String(d[0])} cor={destaque ? (d[1] === COR.verde ? '#7ee0a8' : d[1] === COR.verm ? '#ffb199' : '#c9cbe0') : d[1]} /> : <div className={'min-h-[22px] text-[12px] ' + (destaque ? 'text-white/50' : 'text-slate-400')}>{apoio ?? ''}</div>}</div>
    </div>
  )
}
function Quadro({ titulo, sub, children, className = '' }: { titulo: string; sub: string; children: ReactNode; className?: string }) {
  return (
    <div className={'rounded-2xl border border-[#e3e6ee] bg-white p-4 ' + className}>
      <h3 className="text-[14px] font-semibold text-ink">{titulo}</h3>
      <p className="mb-2 mt-0.5 text-[12px] text-slate-500">{sub}</p>
      {children}
    </div>
  )
}
function Secao({ titulo, sub, acoes, children }: { titulo: string; sub?: string; acoes?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-[17px] font-semibold tracking-tight text-ink">{titulo}</h2>{sub && <p className="mt-0.5 text-[12.5px] text-slate-500">{sub}</p>}</div>
        {acoes}
      </div>
      {children}
    </section>
  )
}
function Perfil({ R, r0, B, tipo }: { R: Bloco; r0: number; B: PainelB; tipo: Tipo }) {
  const g = (i: number) => R[r0 + i]
  const trio = (i: number): [Esc, string][] => [[g(i), COR.verde], [g(i + 1), COR.verm], [g(i + 2), COR.suave]]
  const cor = tipo === 'performance' ? COR.teal : COR.roxo
  return (
    <div aria-label={tipo === 'performance' ? 'Performance' : 'Executiva'}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Cartao rotulo="C-SAT" destaque valor={pct(g(4))} deltas={trio(30)} />
        <Cartao rotulo="Respostas" valor={num(g(0))} deltas={trio(27)} />
        <Cartao rotulo="Nota média (1 a 5)" valor={num(g(6), 2)} deltas={trio(33)} />
        <Cartao rotulo="% de negativas" valor={pct(g(5))} deltas={trio(36)} />
        <Cartao rotulo="Respondentes únicos" valor={num(g(7))} deltas={[]} apoio={String(g(39) ?? '')} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Quadro titulo="Evolução da satisfação" sub={B.legendas[tipo]}><Evolucao semanas={B.semanas} valores={B.evolucao[tipo]} cor={cor} /></Quadro>
        <Quadro titulo="Distribuição das notas" sub="Participação de cada nota no total de respostas"><Notas valores={B.notas[tipo]} /></Quadro>
        <Quadro titulo="Satisfação por motivo avaliado" sub="C-SAT de cada aspecto escolhido na pesquisa"><Motivos nomes={B.motivos.nomes} valores={B.motivos[tipo]} cor={tipo === 'performance' ? '#3bb8c3' : '#8c86e0'} /></Quadro>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {([['Elogio em destaque', '#1f7a4d', 40], ['Comentário neutro', '#8a6d1d', 41], ['Crítica em destaque', '#c2410c', 42]] as [string, string, number][]).map(([rot, c, i]) => (
          <figure key={i} className="rounded-2xl border border-[#e3e6ee] bg-white p-4" style={{ boxShadow: `inset 3px 0 0 ${c}` }}>
            <figcaption className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: c }}>{rot}</figcaption>
            <blockquote className="mt-1.5 text-[13px] leading-relaxed text-slate-700">{String(g(i) ?? '')}</blockquote>
          </figure>
        ))}
      </div>
    </div>
  )
}

export default function PainelNovo({ base, calc, params, categorias, onVoltar, filtros, onFiltros, carteiras = [] }: { carteiras?: { analista: string; clientes: string[] }[]; filtros?: Filtros; onFiltros?: (f: Filtros) => void; base: { linha: Record<string, Esc> }[]; calc: Calculada[]; params: Parametros; categorias: { categoria: Esc; tipo: Esc }[]; onVoltar?: () => void }) {
  const [F0, setF0] = useState<Filtros>(FILTROS_INICIAIS)
  const F = filtros ?? F0, setF = onFiltros ?? setF0
  const L = useMemo(() => aplicarFiltros(base, calc, F), [base, calc, F])
  const A = useMemo(() => painelA(L, params), [L, params])
  const B = useMemo(() => painelB(L, A, dmy2), [L, A])
  const [O, setO] = useState<OpcoesPareto>(OPCOES_PARETO_PADRAO)
  const C = useMemo(() => painelC(L, categorias, B.motivos.nomes, O, params), [L, categorias, B, O, params])
  const lista = useMemo(() => {
    const val = (k: string) => ptSort(unicos(calc.map((c) => String(c[k] ?? ''))))
    const meses = [...new Map(calc.filter((c) => c['Mes_Label'] !== '').map((c) => [String(c['Mes_Label']), c['Mes_Inicio'] as number])).entries()].sort((a, b) => a[1] - b[1]).map((x) => x[0])
    return { meses, site: val('NomeSite'), cliente: val('Cliente'), emp: val('EMP'), motivo: ptSort(unicos(base.map((b) => String(b.linha['Motivo'] ?? '')))), categoria: unicos(calc.map((c) => String(c['Categoria'] ?? ''))) }
  }, [base, calc])
  const tipo: Tipo = F.perfil === PERFIL_EXECUTIVA ? 'executiva' : 'performance'
  const perfilAtual = PERFIS.find((p) => p.k === tipo)!
  const validas = calc.filter((c) => c['Valido'] === 1).length
  const dup = calc.filter((c) => String(c['Status_Registro']).startsWith('Duplicado')).length, inv = calc.filter((c) => String(c['Status_Registro']).startsWith('Inválido')).length
  const datas = L.filter((l) => l.analise).map((l) => l.c['Data'] as number)
  const periodo = datas.length ? `${dmy(Math.min(...datas))} – ${dmy(Math.max(...datas))}` : 'sem dados no recorte'
  const campo = 'campo rounded-lg border border-[#d9dce5] bg-white px-2.5 py-1.5 text-[13px] text-ink focus:border-turq focus:outline-none focus:ring-[3px] focus:ring-turq/15'
  const rot = 'flex flex-col gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500'
  const sel = (r: string, k: keyof Filtros, ops: string[]) => (
    <label className={rot}>{r}
      <select className={campo} value={F[k] as string} onChange={(e) => setF({ ...F, [k]: e.target.value })}>
        <option>{TODOS}</option>{ops.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  )
  const dt = (r: string, k: 'dataIni' | 'dataFim') => (
    <label className={rot}>{r}
      <CampoData iso={serialParaIso(F[k])} className={campo} onCommit={(iso) => setF({ ...F, [k]: isoParaSerial(iso) })} />
    </label>
  )
  const filtrado = JSON.stringify({ ...F, perfil: '' }) !== JSON.stringify({ ...FILTROS_VAZIOS, perfil: '' })
  return (
    <div className="h-full overflow-auto bg-papel px-5 py-5 md:px-7">
      {/* Cabeçalho + troca de perfil */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-turq">Pesquisa de satisfação</div>
          <h1 className="text-[26px] font-semibold tracking-tight text-ink">C-SAT Rocco</h1>
          <p className="mt-0.5 text-[13px] text-slate-500">{periodo} · {validas.toLocaleString('pt-BR')} respostas válidas na base{dup + inv ? ` (${dup} duplicadas e ${inv} inválidas ignoradas)` : ''}</p>
        </div>
        <div className="cs-perfis relative grid grid-cols-2 rounded-2xl border border-[#e3e6ee] bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)]" role="tablist" aria-label="Perfil">
          <span aria-hidden className="cs-indicador absolute bottom-1 top-1 rounded-xl bg-[#171a30]" style={{ left: 4, width: 'calc(50% - 4px)', transform: `translateX(${tipo === 'executiva' ? '100%' : '0'})` }} />
          {PERFIS.map((p) => (
            <button key={p.k} role="tab" aria-selected={tipo === p.k} onClick={() => setF({ ...F, perfil: p.valor })}
              className={'cs-perfil relative z-[1] min-w-[170px] rounded-xl px-5 py-2.5 text-left ' + (tipo === p.k ? 'text-white' : 'text-slate-600')}>
              <span className="block text-[14px] font-semibold">{p.nome}</span>
              <span className={'block text-[11.5px] ' + (tipo === p.k ? 'text-white/60' : 'text-slate-400')}>Respondida pelos {p.quem}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Filtros */}
      <div className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#e3e6ee] bg-white px-4 py-3">
        {dt('Data inicial', 'dataIni')}{dt('Data final', 'dataFim')}
        {sel('Mês', 'mes', lista.meses)}{sel('Site', 'site', lista.site)}{sel('Operação', 'cliente', lista.cliente)}{sel('Empresa', 'emp', lista.emp)}
        {sel('Nota', 'nota', ['1', '2', '3', '4', '5'])}
        <label className={rot}>Analista
          <select className={campo} value={F.analista} title="C-SAT dos clientes da carteira do analista (Cockpit → Carteiras)"
            onChange={(e) => { const a = carteiras.find((x) => x.analista === e.target.value); setF({ ...F, analista: e.target.value, clientes: a ? a.clientes.map((c) => c.trim().toLowerCase()) : null }) }}>
            <option>{TODOS}</option>{carteiras.map((c) => <option key={c.analista}>{c.analista}</option>)}
          </select>
        </label>
        {sel('Motivo', 'motivo', lista.motivo)}{sel('Categoria do comentário', 'categoria', lista.categoria)}{sel('Sentimento', 'sentimento', ['Positiva', 'Neutra', 'Negativa'])}
        {filtrado && <button className="botao ml-auto rounded-lg px-3 py-1.5 text-[12.5px] font-medium text-turq hover:bg-papel" onClick={() => setF({ ...FILTROS_VAZIOS, perfil: F.perfil })}>Limpar filtros</button>}
      </div>

      <Secao titulo={`Visão ${perfilAtual.nome}`} sub={`Respostas dos ${perfilAtual.quem} no recorte · C-SAT = (notas 4 + 5) ÷ total de respostas`}>
        <div key={tipo} className="cs-troca"><Perfil R={tipo === 'performance' ? A.performance : A.executiva} r0={tipo === 'performance' ? 3 : 47} B={B} tipo={tipo} /></div>
      </Secao>

      <Secao titulo="Pareto dos problemas relatados" sub={C.pareto.texto}
        acoes={<div className="flex flex-wrap items-end gap-3">
          <label className={rot}>Base do Pareto<select className={campo} value={O.base} onChange={(e) => setO({ ...O, base: e.target.value })}>{BASES_PARETO.map((b) => <option key={b}>{b}</option>)}</select></label>
          <label className={rot}>Incluir sem detalhe<select className={campo} value={O.semDetalhe ? 'Sim' : 'Não'} onChange={(e) => setO({ ...O, semDetalhe: e.target.value === 'Sim' })}><option>Não</option><option>Sim</option></select></label>
        </div>}>
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
          <Quadro titulo="Ocorrências por motivo" sub="Barras: % do total por categoria · linha: % acumulado (classe A = até ~80% das ocorrências)"><Pareto itens={C.pareto.linhas.slice(0, 8)} /></Quadro>
          <Quadro titulo="Ranking dos motivos" sub="Participação · % acumulado · classe ABC">
            <ol className="mt-1 divide-y divide-[#eef0f4] text-[13px]">
              {C.pareto.ranking.filter((r) => r.texto !== '').map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-ink">{r.texto}</span>
                  <b className="flex h-6 w-6 flex-none items-center justify-center rounded-md text-[11px] text-white" style={{ background: r.classe === 'A' ? '#171a30' : r.classe === 'B' ? '#7c83a8' : '#c5c9dc' }}>{r.classe}</b>
                </li>
              ))}
              {!C.pareto.ranking.some((r) => r.texto !== '') && <li className="py-3 text-center text-slate-400">Sem problemas relatados no recorte.</li>}
            </ol>
          </Quadro>
        </div>
      </Secao>

      <Secao titulo="Mês × mês: onde agir" sub={`Último mês com dados no recorte comparado ao anterior · ${C.textoComparacao}`}>
        <div className="grid gap-3 lg:grid-cols-3">
          <Quadro titulo="Evolução do C-SAT" sub={C.textoEvolucao}><LinhasMeses rotulos={C.seis.rotulos} csat={C.seis.csat} /></Quadro>
          <Quadro titulo="Satisfação por motivo" sub="C-SAT por aspecto avaliado"><ColunasMesMes nomes={C.motivos.nomes} ant={C.motivos.ant} atual={C.motivos.ref} rotAnt={C.rotAnt} rotRef={C.rotRef} /></Quadro>
          <Quadro titulo="Principais pontos de melhoria" sub="% das negativas com motivo identificado"><BarrasMesMes nomes={C.melhorias.nomes} ant={C.melhorias.ant} atual={C.melhorias.ref} rotAnt={C.rotAnt} rotRef={C.rotRef} max={0} /></Quadro>
          <Quadro titulo="C-SAT por site" sub="Os 6 sites com mais respostas"><BarrasMesMes nomes={C.sites.nomes} ant={C.sites.csatAnt} atual={C.sites.csatRef} rotAnt={C.rotAnt} rotRef={C.rotRef} /></Quadro>
          <Quadro titulo="% de negativas por site" sub="Participação das notas 1 e 2"><BarrasMesMes nomes={C.sites.nomes} ant={C.sites.negAnt} atual={C.sites.negRef} rotAnt={C.rotAnt} rotRef={C.rotRef} max={0} /></Quadro>
          <Quadro titulo="Temas mais mencionados" sub="% das respostas com cada tema"><BarrasMesMes nomes={C.temas.nomes} ant={C.temas.ant} atual={C.temas.ref} rotAnt={C.rotAnt} rotRef={C.rotRef} max={0} /></Quadro>
        </div>
        <Quadro className="mt-3" titulo="Comentários que pedem ação" sub="Reclamações recentes em notas 1 e 2, sem repetições">
          {C.acoes.every((a) => a.texto === '') ? <p className="text-[13px] text-slate-400">Sem reclamações no recorte.</p> : (
            <div className="grid gap-3 md:grid-cols-3">{C.acoes.filter((a) => a.texto !== '').map((a, i) => (
              <div key={i} className="rounded-xl bg-papel p-3 text-[13px]" style={{ boxShadow: 'inset 3px 0 0 #c2410c' }}><b className="font-medium text-ink">{a.texto}</b><div className="mt-1 text-[12px] text-slate-500">{a.sub}</div></div>
            ))}</div>
          )}
        </Quadro>
      </Secao>
      {onVoltar && <p className="mt-6 text-[12px] text-slate-500"><button className="underline" onClick={onVoltar}>Voltar ao painel anterior</button></p>}
    </div>
  )
}
