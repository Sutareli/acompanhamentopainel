/** Conferência: compara o cálculo nativo com o do motor de planilha (os dois com os mesmos dados). */
import type { Pasta, Modelo } from '../motor/pasta'
import type { Esc } from '../motor/valores'
import type { Dados } from '../dados'
import { Cadastros, calcularBase, COLUNAS_CALCULADAS, trim } from './base'
import { aplicarFiltros, Filtros, FILTROS_VAZIOS, painelA, painelB, painelC, Parametros, PARAMETROS_PADRAO, TODOS } from './painel'
import { dataDe } from '../motor/valores'
import { analiseDetalhada } from './analise'
import { evolucao } from './evolucao'
import { comentarios, TODAS } from './comentarios'

type Ajustes = Dados['ajustes']
const celulas = (aj: Ajustes, folha: string) => { const m = new Map<string, Esc>(); for (const a of aj) if (a.folha === folha) m.set(a.celula, a.valor); return m }

/** Monta os cadastros a partir do que está gravado (mesmas posições da planilha: Regras, Cadastros e Hierarquia). */
export function lerCadastros(aj: Ajustes, modelo?: Modelo): Cadastros {
  /* o que não foi gravado no banco vale o que está no modelo da planilha (ex.: nomes das colunas da Hierarquia) */
  const comModelo = (folha: string) => {
    const m = celulas(aj, folha)
    const cel = modelo?.sheets[folha]?.cells ?? {}
    for (const [k, v] of Object.entries(cel)) if (!m.has(k) && v.length > 1 && v[1] !== null && v[1] !== undefined && (typeof v[1] === 'string' || typeof v[1] === 'number')) m.set(k, v[1] as Esc)
    return m
  }
  const R = comModelo('Regras'), C = comModelo('Cadastros'), Hh = comModelo('Hierarquia')
  const v = (m: Map<string, Esc>, r: number, c: number) => m.get(r + ',' + c) ?? null
  const tab = <T,>(m: Map<string, Esc>, r1: number, r2: number, f: (r: number) => T, vazia: (x: T) => boolean) => { const o: T[] = []; for (let r = r1; r <= r2; r++) { const x = f(r); if (!vazia(x)) o.push(x) } return o }
  const campos: [keyof Cadastros['hier'], number][] = [['Matrícula', 8], ['Nome', 9], ['Site', 10], ['Supervisor', 11], ['Coordenador', 12], ['Gerente', 13], ['Superintendente', 14], ['Diretoria', 15]]
  const hier = Object.fromEntries(campos.map(([k, r]) => [k, { colab: String(v(Hh, r, 3) ?? ''), staff: String(v(Hh, r, 4) ?? '') }])) as Cadastros['hier']
  return {
    hier,
    regras: tab(R, 6, 131, (r) => ({ palavra: v(R, r, 10), categoria: v(R, r, 11) }), (x) => x.palavra === null && x.categoria === null),
    categorias: tab(R, 6, 21, (r) => ({ categoria: v(R, r, 2), tipo: v(R, r, 3) }), (x) => x.categoria === null),
    clientes: tab(C, 5, 58, (r) => ({ cliente: v(C, r, 1), empresa: v(C, r, 2), diretor: v(C, r, 3) }), (x) => x.cliente === null),
    campanhas: tab(C, 5, 1089, (r) => ({ campanha: v(C, r, 5), empresa: v(C, r, 7), diretor: v(C, r, 8) }), (x) => x.campanha === null),
    termos: Array.from({ length: 32 }, (_, i) => v(R, 6 + i, 13)),
    sites: tab(C, 5, 24, (r) => ({ sigla: v(C, r, 10), site: v(C, r, 11) }), (x) => x.sigla === null),
  }
}

export interface Divergencia { coluna: string; linha: number; nativo: Esc; planilha: Esc }
export interface Conferencia { linhas: number; colunas: number; divergentes: Record<string, number>; amostras: Divergencia[]; total: number; painel?: { celulas: number; total: number; amostras: string[] }; analise?: { celulas: number; total: number; amostras: string[] }; evolucao?: { celulas: number; total: number; amostras: string[] }; comentarios?: { celulas: number; total: number; amostras: string[] } }

const norm = (v: Esc): string => (v === null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v))

export function conferir(modelo: Modelo, pasta: Pasta, dados: Dados): Conferencia {
  const t = modelo.tables['tbAvaliacoes']
  const cad = lerCadastros(dados.ajustes, modelo)
  const calc = calcularBase(dados.base.map((b) => ({ id: b.id, linha: b.linha, cat_manual: b.cat_manual })),
    { colab: dados.quadros['Quadro Colaboradores'] ?? [], staff: dados.quadros['Quadro STAFF'] ?? [] }, cad)
  const div: Record<string, number> = {}; const am: Divergencia[] = []
  let total = 0
  COLUNAS_CALCULADAS.forEach((nome) => {
    const c = t.c0 + t.cols.indexOf(nome); if (c < t.c0) return
    calc.forEach((o, i) => {
      const a = o[nome] ?? null, b = pasta.valor(t.sheet, t.r0 + 1 + i, c)
      if (norm(a) !== norm(b)) { total++; div[nome] = (div[nome] ?? 0) + 1; if (am.length < 40) am.push({ coluna: nome, linha: i + 1, nativo: a, planilha: b }) }
    })
  })
  void trim
  /* Painel · bloco A: filtros lidos do próprio Painel da planilha, para os dois lados verem o mesmo recorte */
  const f = (c: number) => { const v = pasta.valor('Dashboard', 6, c); return v === null || v === '' ? null : v }
  const txtF = (c: number) => (f(c) === null ? TODOS : String(f(c)))
  const F: Filtros = { ...FILTROS_VAZIOS, dataIni: typeof f(4) === 'number' ? (f(4) as number) : null, dataFim: typeof f(6) === 'number' ? (f(6) as number) : null,
    mes: txtF(8), perfil: txtF(10), site: txtF(13), cliente: txtF(15), emp: txtF(18), nota: txtF(19), superv: txtF(20), motivo: txtF(24), categoria: txtF(26), sentimento: txtF(29) }
  const R = (c: number) => { const v = pasta.valor('Regras', 25 + c, 3); return typeof v === 'number' ? v : null }
  const P: Parametros = { meta: R(0) ?? PARAMETROS_PADRAO.meta, minSemana: R(2) ?? PARAMETROS_PADRAO.minSemana, z: R(5) ?? PARAMETROS_PADRAO.z, minAmostra: R(1) ?? PARAMETROS_PADRAO.minAmostra, minSemTend: R(3) ?? PARAMETROS_PADRAO.minSemTend, limTend: R(4) ?? PARAMETROS_PADRAO.limTend }
  const L = aplicarFiltros(dados.base, calc, F)
  const A = painelA(L, P)
  const feitos: Record<number, Esc> = { ...A.performance, ...A.executiva, ...A.geral }
  let pt = 0, pc = 0; const pam: string[] = []
  const dm = (s: number) => { const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') }
  const B = painelB(L, A, dm)
  feitos[46] = B.legendas.performance; feitos[90] = B.legendas.executiva; feitos[134] = B.legendas.geral
  for (const [r, v] of Object.entries(feitos)) {
    pc++
    const b = pasta.valor('Dashboard', +r, 39)
    if (norm(v) !== norm(b)) { pt++; if (pam.length < 20) pam.push(`AM${r}: novo = «${String(v)}» · atual = «${String(b)}»`) }
  }
  /* dados dos gráficos: notas (AP/AQ 4–8), motivos (AS 4–6; AT/AU), semanas (BN 5–16; BO/BP/BQ) */
  const cmp = (rot: string, r: number, c: number, v: Esc) => { pc++; const b = pasta.valor('Dashboard', r, c); const bb = b !== null && typeof b === 'object' ? '#N/A' : b; if (norm(v) !== norm(bb as Esc)) { pt++; if (pam.length < 30) pam.push(`${rot}: novo = «${String(v)}» · atual = «${String(bb)}»`) } }
  B.notas.performance.forEach((v, i) => cmp(`Nota ${i + 1} Performance`, 4 + i, 42, v)); B.notas.executiva.forEach((v, i) => cmp(`Nota ${i + 1} Executiva`, 4 + i, 43, v))
  for (let i = 0; i < 3; i++) { cmp(`Motivo ${i + 1}`, 4 + i, 45, B.motivos.nomes[i] ?? ''); cmp(`Motivo ${i + 1} Perf.`, 4 + i, 46, B.motivos.nomes[i] === undefined ? 0 : B.motivos.performance[i]); cmp(`Motivo ${i + 1} Exec.`, 4 + i, 47, B.motivos.nomes[i] === undefined ? 0 : B.motivos.executiva[i]) }
  for (let i = 0; i < 12; i++) {
    const w = B.semanas[i]
    cmp(`Semana ${i + 1}`, 5 + i, 66, w ? w.inicio : '#N/A')
    cmp(`Semana ${i + 1} Perf.`, 5 + i, 67, w ? B.evolucao.performance[i] ?? '#N/A' : '#N/A'); cmp(`Semana ${i + 1} Exec.`, 5 + i, 68, w ? B.evolucao.executiva[i] ?? '#N/A' : '#N/A'); cmp(`Semana ${i + 1} Geral`, 5 + i, 69, w ? B.evolucao.geral[i] ?? '#N/A' : '#N/A')
  }
  /* Painel · bloco C: Pareto e comparativo mês × mês */
  const opB = pasta.valor('Dashboard', 8, 24), opS = pasta.valor('Dashboard', 8, 29)
  const O = { base: typeof opB === 'string' && opB !== '' ? opB : 'Negativas e neutras (1–3)', semDetalhe: opS === 'Sim' }
  const C = painelC(L, cad.categorias, B.motivos.nomes, O, P)
  for (const [r, v] of Object.entries(C.aux)) {
    pc++; const b = pasta.valor('Dashboard', +r, 39)
    if (norm(v) !== norm(b)) { pt++; if (pam.length < 30) pam.push(`AM${r}: novo = «${String(v)}» · atual = «${String(b)}»`) }
  }
  const col = (rot: string, folha: string, r0: number, c: number, n: number, vals: Esc[], vazio: Esc) => {
    for (let i = 0; i < n; i++) { pc++; const b = pasta.valor(folha, r0 + i, c); const bb = b !== null && typeof b === 'object' ? '#N/A' : b; const v = i < vals.length ? vals[i] : vazio; if (norm(v) !== norm(bb as Esc)) { pt++; if (pam.length < 30) pam.push(`${rot} ${i + 1}: novo = «${String(v)}» · atual = «${String(bb)}»`) } }
  }
  const nulo = (a: (number | null)[]) => a.map((x) => (x === null ? '#N/A' : x))
  col('6 meses · mês', 'Dashboard', 5, 75, 6, C.seis.rotulos, ''); col('6 meses · C-SAT', 'Dashboard', 5, 76, 6, nulo(C.seis.csat), '#N/A'); col('6 meses · % neg.', 'Dashboard', 5, 77, 6, nulo(C.seis.neg), '#N/A')
  col('Motivos', 'Dashboard', 4, 79, 3, C.motivos.nomes, ''); col('Motivos mês ant.', 'Dashboard', 4, 80, 3, C.motivos.ant, 0); col('Motivos mês ref.', 'Dashboard', 4, 81, 3, C.motivos.ref, 0)
  col('Melhorias', 'Dashboard', 4, 95, 5, C.melhorias.nomes, ''); col('Melhorias ant.', 'Dashboard', 4, 96, 5, C.melhorias.ant, 0); col('Melhorias ref.', 'Dashboard', 4, 97, 5, C.melhorias.ref, 0)
  col('Temas', 'Dashboard', 4, 99, 6, C.temas.nomes, ''); col('Temas ant.', 'Dashboard', 4, 100, 6, C.temas.ant, 0); col('Temas ref.', 'Dashboard', 4, 101, 6, C.temas.ref, 0)
  col('Sites', 'Dashboard', 4, 114, 6, C.sites.nomes, ''); col('Sites C-SAT ant.', 'Dashboard', 4, 115, 6, C.sites.csatAnt, 0); col('Sites C-SAT ref.', 'Dashboard', 4, 116, 6, C.sites.csatRef, 0)
  col('Sites neg. ant.', 'Dashboard', 4, 117, 6, C.sites.negAnt, 0); col('Sites neg. ref.', 'Dashboard', 4, 118, 6, C.sites.negRef, 0); col('Sites n ant.', 'Dashboard', 4, 119, 6, C.sites.nAnt, 0); col('Sites n ref.', 'Dashboard', 4, 120, 6, C.sites.nRef, 0)
  const PL = C.pareto.linhas
  col('Pareto categoria', 'Calc', 5, 121, 8, PL.map((x) => x.categoria), ''); col('Pareto qtd', 'Calc', 5, 122, 8, PL.map((x) => x.qtd), ''); col('Pareto %', 'Calc', 5, 123, 8, PL.map((x) => x.pct), ''); col('Pareto acum.', 'Calc', 5, 124, 8, PL.map((x) => x.acum), ''); col('Pareto classe', 'Calc', 5, 125, 8, PL.map((x) => x.classe), '')
  /* Análise detalhada */
  const AD = analiseDetalhada(L, cad.categorias, cad.termos ?? [], P)
  let ac = 0, at = 0; const aam: string[] = []
  for (const [k, v] of Object.entries(AD.celulas)) {
    const [r, c] = k.split(',').map(Number); ac++
    const b = pasta.valor('Análise Detalhada', r, c), bb = b !== null && typeof b === 'object' ? '#N/A' : b
    if (norm(v) !== norm(bb as Esc)) { at++; if (aam.length < 30) aam.push(`Análise ${String.fromCharCode(64 + c)}${r}: novo = «${String(v)}» · atual = «${String(bb)}»`) }
  }
  /* Evolução (ignora período e mês; usa os demais filtros) */
  const EV = evolucao(L, cad.categorias, P)
  let ec = 0, et = 0; const eam: string[] = []
  const letra = (c: number) => (c > 26 ? String.fromCharCode(64 + Math.floor((c - 1) / 26)) : '') + String.fromCharCode(65 + ((c - 1) % 26))
  for (const [folha, mapa] of [['Evolução', EV.celulas], ['Calc', EV.calc]] as [string, Record<string, Esc>][]) {
    for (const [k, v] of Object.entries(mapa)) {
      const [r, c] = k.split(',').map(Number); ec++
      const b = pasta.valor(folha, r, c), bb = b !== null && typeof b === 'object' ? '#N/A' : b
      if (norm(v) !== norm(bb as Esc)) { et++; if (eam.length < 30) eam.push(`${folha === 'Calc' ? 'Calc ' : 'Evolução '}${letra(c)}${r}: novo = «${String(v)}» · atual = «${String(bb)}»`) }
    }
  }
  /* Comentários: filtros lidos da própria aba (F5 categoria, F6 sentimento, F7 incluir repetidos) */
  const xv = (r: number, pad: string) => { const v = pasta.valor('Comentários', r, 6); return v === null || v === '' ? pad : String(v) }
  const CM = comentarios(L, { categoria: xv(5, TODAS), sentimento: xv(6, '(Todos)'), repetidos: xv(7, 'Não') === 'Sim' ? 'Sim' : 'Não' })
  let cc = 0, ct = 0; const cam: string[] = []
  for (const [k, v] of Object.entries(CM.celulas)) {
    const [r, c] = k.split(',').map(Number); cc++
    const b = pasta.valor('Comentários', r, c), bb = b !== null && typeof b === 'object' ? '#N/A' : b
    if (norm(v) !== norm(bb as Esc)) { ct++; if (cam.length < 30) cam.push(`Comentários ${letra(c)}${r}: novo = «${String(v).slice(0, 60)}» · atual = «${String(bb).slice(0, 60)}»`) }
  }
  return { linhas: calc.length, colunas: COLUNAS_CALCULADAS.length, divergentes: div, amostras: am, total, painel: { celulas: pc, total: pt, amostras: pam }, analise: { celulas: ac, total: at, amostras: aam }, evolucao: { celulas: ec, total: et, amostras: eam }, comentarios: { celulas: cc, total: ct, amostras: cam } }
}
