/**
 * C-SAT Rocco · Evolução nativa (semanal, mensal e por categoria).
 * Os resultados levam as coordenadas "linha,coluna" da aba Evolução (e da aba Calc, para os dados dos gráficos),
 * para a conferência comparar célula a célula com o motor atual. Esta aba ignora o filtro de período e do mês.
 */
import type { Esc } from '../motor/valores'
import { dataDe } from '../motor/valores'
import { fixed, Linha, Parametros, somaMes } from './painel'

export interface Periodo { inicio: number | ''; rotulo: string; aval: number | ''; pos: number | ''; neu: number | ''; neg: number | ''; csat: number | ''; pctNeg: number | ''; nota: number | ''; delta: number | ''; signif: string }
export interface LinhaCat { nome: string; tipo: Esc; semanas: (number | '')[]; ultima: number | ''; anterior: number | ''; dQtd: number | ''; dPart: number | ''; sinal: string }
export interface Evolucao {
  celulas: Record<string, Esc>      // aba Evolução
  calc: Record<string, Esc>         // aba Calc (dados dos gráficos)
  semanas: Periodo[]; meses: Periodo[]
  tendencia: { validas: number; inclinacao: number | ''; r2: number | ''; classificacao: string }
  semanasCab: (number | '')[]; categorias: LinhaCat[]
}

const txt = (v: Esc | undefined) => (v === null || v === undefined ? '' : String(v))
const eq = (a: Esc | undefined, b: string) => txt(a).toLowerCase() === b.toLowerCase()
const MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const NA = '#N/A'

export function evolucao(L: Linha[], categorias: { categoria: Esc; tipo: Esc }[], P: Parametros): Evolucao {
  const minSem = P.minSemana, Z = P.z, minTend = P.minSemTend ?? 4, limTend = P.limTend ?? 1
  const T = L.filter((l) => l.tendencia)
  const E: Record<string, Esc> = {}, K: Record<string, Esc> = {}
  const setE = (r: number, c: number, v: Esc) => { E[r + ',' + c] = v }
  const setK = (r: number, c: number, v: Esc) => { K[r + ',' + c] = v }

  const nums = (campo: string) => T.map((l) => l.c[campo]).filter((x): x is number => typeof x === 'number' && x > 0)
  const semanasV = nums('Semana_Inicio'), mesesV = nums('Mes_Inicio')
  const M3 = semanasV.length ? Math.max(...semanasV) : 0, O3 = semanasV.length ? Math.min(...semanasV) : 0
  const Q3 = M3 === 0 ? 0 : (M3 - O3) / 7 + 1, S3 = Q3 > 12 ? M3 - 77 : O3
  const AC3 = mesesV.length ? Math.max(...mesesV) : 0, AE3 = mesesV.length ? Math.min(...mesesV) : 0
  const ym = (s: number) => { const d = dataDe(s); return d.y * 12 + d.m }
  const AG3 = AC3 === 0 ? 0 : ym(AC3) - ym(AE3) + 1, AI3 = AG3 > 12 ? somaMes(AC3, -11) : AE3

  const estat = (rot: (s: number) => string, inicioK: (k: number) => number | '', campo: string, vazioCalc: number, colCalc: number[], linhaE0: number): Periodo[] => {
    const R: Periodo[] = []
    for (let k = 0; k < 12; k++) {
      const ini = inicioK(k), r = 5 + k
      if (ini === '') { R.push({ inicio: '', rotulo: '', aval: '', pos: '', neu: '', neg: '', csat: '', pctNeg: '', nota: '', delta: '', signif: '' }); continue }
      const x = T.filter((l) => l.c[campo] === ini)
      const n = x.length, f = (s: string) => x.filter((l) => l.c['Sentimento'] === s).length
      const csat: number | '' = n === 0 ? '' : f('Positiva') / n, pctNeg: number | '' = n === 0 ? '' : f('Negativa') / n
      const nota: number | '' = n === 0 ? '' : x.reduce((s, l) => s + (l.c['Nota_Num'] as number), 0) / n
      R.push({ inicio: ini, rotulo: rot(ini), aval: n, pos: f('Positiva'), neu: f('Neutra'), neg: f('Negativa'), csat, pctNeg, nota, delta: '', signif: '' })
      void r
    }
    /* Δ e significância (teste de duas proporções) contra o período anterior */
    for (let k = 1; k < 12; k++) {
      const a = R[k], b = R[k - 1]
      if (a.csat === '' || b.csat === '') continue
      a.delta = ((a.csat as number) - (b.csat as number)) * 100
      const na = a.aval as number, nb = b.aval as number
      if (Math.min(na, nb) < minSem) { a.signif = 'amostra pequena'; continue }
      const pp = ((a.pos as number) + (b.pos as number)) / (na + nb)
      const den = Math.sqrt(pp * (1 - pp) * (1 / na + 1 / nb))
      const z = ((a.pos as number) / na - (b.pos as number) / nb) / den
      a.signif = Number.isFinite(z) && Math.abs(z) >= Z ? 'significativa' : 'não significativa'
    }
    R.forEach((p, k) => {
      const re = linhaE0 + k, rc = 5 + k
      setE(re, 2, p.inicio === '' ? '' : campo === 'Semana_Inicio' ? p.inicio : p.rotulo)
      setE(re, 3, p.aval); setE(re, 4, p.pos); setE(re, 5, p.neu); setE(re, 6, p.neg); setE(re, 7, p.csat); setE(re, 8, p.pctNeg); setE(re, 9, p.nota)
      if (k > 0) { setE(re, 10, p.delta); setE(re, 11, p.signif) }
      /* dados dos gráficos na aba Calc */
      setK(rc, colCalc[0], p.rotulo); setK(rc, colCalc[1], p.csat === '' ? NA : p.csat); setK(rc, colCalc[2], p.pctNeg === '' ? NA : p.pctNeg)
      setK(rc, colCalc[3], p.aval === '' || p.aval === 0 ? NA : p.aval)
    })
    void vazioCalc
    return R
  }
  const dm = (s: number) => { const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') }
  const semanasCab: (number | '')[] = Array.from({ length: 12 }, (_, k) => (M3 === 0 ? '' : S3 + 7 * k <= M3 ? S3 + 7 * k : ''))
  /* colunas da aba Calc: N (14) rótulo, V (22) C-SAT, W (23) % neg., X (24) volume; meses: AD (30), AL (38), AM (39), AN (40) */
  const semanas = estat(dm, (k) => semanasCab[k], 'Semana_Inicio', 0, [14, 22, 23, 24], 13)
  const mesesCab: (number | '')[] = Array.from({ length: 12 }, (_, k) => (AC3 === 0 ? '' : somaMes(AI3, k) <= AC3 ? somaMes(AI3, k) : ''))
  const meses = estat((s) => { const d = dataDe(s); return MES[d.m - 1] + '/' + String(d.y).slice(-2) }, (k) => mesesCab[k], 'Mes_Inicio', 0, [30, 38, 39, 40], 29)
  /* semanas: a coluna B mostra o início da semana (serial); no mensal, o rótulo (Calc!AD) */
  semanas.forEach((p, k) => { setE(13 + k, 2, p.inicio) })

  /* leitura de tendência: inclinação (p.p./semana) e R² das semanas com amostra adequada */
  const pts: [number, number][] = []
  semanas.forEach((p, k) => { if (typeof p.aval === 'number' && p.aval >= minSem && typeof p.csat === 'number') pts.push([k + 1, p.csat]) })
  const validas = pts.length
  let incl: number | '' = '', r2: number | '' = ''
  const medias = () => { const mx = pts.reduce((s, p) => s + p[0], 0) / validas, my = pts.reduce((s, p) => s + p[1], 0) / validas; let sxy = 0, sxx = 0, syy = 0; pts.forEach(([x, y]) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2 }); return { sxy, sxx, syy } }
  if (validas >= 2) { const { sxy, sxx } = medias(); incl = (sxy / sxx) * 100 }
  if (validas >= 3) { const { sxy, sxx, syy } = medias(); r2 = sxx === 0 || syy === 0 ? NA as unknown as number : (sxy * sxy) / (sxx * syy) }
  const fx = (v: number | '', d: number) => (typeof v === 'number' ? fixed(v, d) : NA)
  let classif: string
  if (validas < minTend) classif = `histórico insuficiente para afirmar tendência (${validas} semana(s) com ao menos ${minSem} avaliações; mínimo de ${minTend}). Variações atuais devem ser lidas como pontuais.`
  else if (typeof incl !== 'number' || typeof r2 !== 'number') classif = NA
  else if (incl >= limTend && r2 >= 0.5) classif = `tendência de MELHORA (+${fx(incl, 1)} p.p./semana, R² ${fx(r2, 2)}).`
  else if (incl <= -limTend && r2 >= 0.5) classif = `tendência de PIORA (${fx(incl, 1)} p.p./semana, R² ${fx(r2, 2)}).`
  else classif = `ESTÁVEL / sem tendência consistente (inclinação ${incl >= 0 ? '+' : ''}${fx(incl, 1)} p.p./semana, R² ${fx(r2, 2)}).`
  setE(6, 6, validas); setE(7, 6, incl); setE(8, 6, r2); setE(7, 27, classif)
  setE(7, 8, classif === NA ? NA : classif.charAt(0).toUpperCase() + classif.slice(1, 400))

  /* evolução dos motivos: contagem de avaliações por categoria e semana */
  const nSem = (s: number) => T.filter((l) => l.c['Semana_Inicio'] === s).length
  const cats: LinhaCat[] = []
  for (let i = 0; i < 16; i++) {
    const nome = txt(categorias[i]?.categoria), r = 45 + i
    const vazio = nome === ''
    const conta = (s: number | '') => (vazio || s === '' ? '' : T.filter((l) => eq(l.c['Categoria'], nome) && l.c['Semana_Inicio'] === s).length)
    const semanasC = semanasCab.map(conta)
    setE(r, 2, nome); semanasC.forEach((v, k) => setE(r, 6 + k, v))
    const ult: number | '' = vazio || M3 === 0 ? '' : conta(M3) as number, ant: number | '' = vazio || M3 === 0 ? '' : conta(M3 - 7) as number
    const dq: number | '' = ult === '' ? '' : ult - (ant as number)
    const nU = nSem(M3), nA = nSem(M3 - 7)
    const dp: number | '' = ult === '' || nU === 0 || nA === 0 ? '' : (ult / nU - (ant as number) / nA) * 100
    const sinal = dp === '' ? '' : (ult as number) + (ant as number) < 5 ? 'poucas ocorrências — acompanhar' : dp >= 5 ? '▲ aumentou' : dp <= -5 ? '▼ diminuiu' : '≈ estável'
    const tipo: Esc = vazio ? '' : categorias[i]?.tipo ?? 0
    setE(r, 18, ult); setE(r, 19, ant); setE(r, 20, dq); setE(r, 21, dp); setE(r, 22, sinal); setE(r, 26, tipo)
    if (!vazio) cats.push({ nome, tipo, semanas: semanasC, ultima: ult, anterior: ant, dQtd: dq, dPart: dp, sinal })
  }
  semanasCab.forEach((v, k) => setE(44, 6 + k, v))
  return { celulas: E, calc: K, semanas, meses, tendencia: { validas, inclinacao: incl, r2, classificacao: classif }, semanasCab, categorias: cats }
}

/** Evolução diária (fora da conferência com a planilha, que não tem essa visão): últimos `dias` dias a partir da última resposta,
 *  com a mesma população da tendência. `mm7` = C-SAT da janela móvel de 7 dias (respostas somadas), que suaviza o dia a dia. */
export interface Dia extends Periodo { mm7: number | '' }
export function diario(L: Linha[], dias: number): Dia[] {
  const T = L.filter((l) => l.tendencia)
  const porDia = new Map<number, Linha[]>()
  T.forEach((l) => { const d = l.c['Data']; if (typeof d === 'number' && d > 0) { const k = Math.floor(d); porDia.set(k, [...(porDia.get(k) || []), l]) } })
  if (porDia.size === 0) return []
  const fim = Math.max(...porDia.keys()), ini = fim - dias + 1
  const R: Dia[] = []
  for (let d = ini; d <= fim; d++) {
    const x = porDia.get(d) || [], n = x.length, f = (s: string) => x.filter((l) => l.c['Sentimento'] === s).length
    const dt = dataDe(d)
    R.push({
      inicio: d, rotulo: String(dt.d).padStart(2, '0') + '/' + String(dt.m).padStart(2, '0'), aval: n, pos: f('Positiva'), neu: f('Neutra'), neg: f('Negativa'),
      csat: n ? f('Positiva') / n : '', pctNeg: n ? f('Negativa') / n : '',
      nota: n ? x.reduce((a, l) => a + (typeof l.c['Nota_Num'] === 'number' ? (l.c['Nota_Num'] as number) : 0), 0) / n : '', delta: '', signif: '', mm7: '',
    })
  }
  R.forEach((p, i) => {
    const j = R.slice(Math.max(0, i - 6), i + 1), n = j.reduce((a, q) => a + (q.aval as number), 0), pos = j.reduce((a, q) => a + (q.pos as number), 0)
    p.mm7 = n ? pos / n : ''
    const prev = R[i - 1]
    if (prev && p.csat !== '' && prev.csat !== '') p.delta = ((p.csat as number) - (prev.csat as number)) * 100
  })
  return R
}
