/**
 * C-SAT Rocco · Análise detalhada nativa.
 * Cada resultado é gravado em `celulas` com a chave "linha,coluna" da aba Análise Detalhada da planilha,
 * para a conferência comparar célula a célula com o motor atual.
 */
import type { Esc } from '../motor/valores'
import { procura } from './base'
import { Linha, Parametros, somaMes } from './painel'

export interface Grupo { nome: string; aval: number; pos: number; neg: number; csat: number | ''; pctNeg: number | ''; nota: number | ''; margem: number | 'n pequeno' | ''; tendAnt: number | ''; tendAtual: number | '' }
export interface AnaliseDetalhada {
  celulas: Record<string, Esc>
  notas: { nota: number; qtd: number; pct: number | ''; acum: number | '' }[]; total: number
  mesAnt: number; mesAtual: number
  sites: Grupo[]; tipos: Grupo[]; operacoes: Grupo[]; motivos: Grupo[]
  categorias: { nome: string; aval: number; pos: number | ''; neu: number | ''; neg: number | ''; nota: number | '' }[]
  termos: { termo: string; mencoes: number; pctNeg: number | '' }[]
}

const txt = (v: Esc | undefined) => (v === null || v === undefined ? '' : String(v))
const eq = (a: Esc | undefined, b: string) => txt(a).toLowerCase() === b.toLowerCase()

/** Lista única (primeira grafia vista), em ordem alfabética, limitada ao tamanho da lista auxiliar da planilha. */
function lista(valores: string[], limite: number): string[] {
  const m = new Map<string, string>()
  for (const v of valores) if (v !== '' && !m.has(v.toLowerCase())) m.set(v.toLowerCase(), v)
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')).slice(0, limite)
}

interface Aux extends Grupo { chave: number }

export function analiseDetalhada(L: Linha[], categorias: { categoria: Esc }[], termos: Esc[], P: Parametros): AnaliseDetalhada {
  const minA = P.minAmostra ?? 5, Z = P.z
  const A = L.filter((l) => l.analise), T = L.filter((l) => l.tendencia)
  const C: Record<string, Esc> = {}
  const set = (r: number, c: number, v: Esc) => { C[r + ',' + c] = v }

  /* A · distribuição das notas */
  const qtd = [1, 2, 3, 4, 5].map((n) => A.filter((l) => l.c['Nota_Num'] === n).length)
  const total = qtd.reduce((a, b) => a + b, 0)
  let ac = 0
  const notas = qtd.map((q, i) => {
    ac += q
    const pct: number | '' = total === 0 ? '' : q / total, acum: number | '' = total === 0 ? '' : ac / total
    set(7 + i, 4, q); set(7 + i, 5, pct); set(7 + i, 6, acum)
    return { nota: i + 1, qtd: q, pct, acum }
  })
  set(12, 4, total); set(12, 5, total === 0 ? '' : 1)

  /* mês de referência da tendência: último mês com dados (ignora o filtro de período) */
  const meses = T.map((l) => l.c['Mes_Inicio']).filter((x): x is number => typeof x === 'number' && x > 0)
  const mesAtual = meses.length ? Math.max(...meses) : 0
  const mesAnt = mesAtual === 0 ? 0 : somaMes(mesAtual, -1)

  /** Agrupa por uma dimensão: lista auxiliar alfabética → estatísticas → chaves de ordenação → top N. */
  const grupos = (campo: (l: Linha) => string, nomes: string[], topo: number): Grupo[] => {
    const aux: Aux[] = nomes.map((nome, i) => {
      const a = A.filter((l) => eq(campo(l), nome))
      const aval = a.length, pos = a.filter((l) => l.c['Sentimento'] === 'Positiva').length, neg = a.filter((l) => l.c['Sentimento'] === 'Negativa').length
      const csat: number | '' = aval === 0 ? '' : pos / aval
      const t = (m: number): number | '' => {
        if (m === 0) return ''
        const x = T.filter((l) => eq(campo(l), nome) && l.c['Mes_Inicio'] === m)
        return x.length === 0 ? '' : x.filter((l) => l.c['Sentimento'] === 'Positiva').length / x.length
      }
      const nota: number | '' = aval === 0 ? '' : a.reduce((s, l) => s + (l.c['Nota_Num'] as number), 0) / aval
      const h = typeof csat === 'number' ? csat : 0
      const margem: number | 'n pequeno' = aval < minA ? 'n pequeno' : Z * Math.sqrt((h * (1 - h)) / aval) * 100
      return { nome, aval, pos, neg, csat, pctNeg: aval === 0 ? '' : neg / aval, nota, margem, tendAnt: t(mesAnt), tendAtual: t(mesAtual),
        chave: aval > 0 ? aval + (1 - (typeof csat === 'number' ? csat : 0)) / 1000 + (i + 1) / 1e9 : -1 }
    })
    return aux.filter((x) => x.chave >= 0).sort((a, b) => b.chave - a.chave).slice(0, topo)
  }
  const grava = (G: Grupo[], topo: number, r0: number, c: { nome: number; aval: number; ant: number }) => {
    for (let i = 0; i < topo; i++) {
      const g = G[i], r = r0 + i
      set(r, c.nome, g ? g.nome : '')
      const v = (k: number, x: Esc) => set(r, c.aval + k, g ? x : '')
      v(0, g?.aval ?? ''); v(1, g?.pos ?? ''); v(2, g?.neg ?? ''); v(3, g?.csat ?? ''); v(4, g?.pctNeg ?? ''); v(5, g?.nota ?? ''); v(6, g?.margem ?? '')
      set(r, c.ant, g ? g.tendAnt : ''); set(r, c.ant + 1, g ? g.tendAtual : '')
    }
  }
  const sites = grupos((l) => txt(l.c['NomeSite']), lista(L.map((l) => txt(l.c['NomeSite'])), 60), 10)
  const motivos = grupos((l) => txt(l.c['Motivo']), lista(L.map((l) => txt(l.c['Motivo'])), 20), 4)
  const tipos = grupos((l) => txt(l.c['EMP']), lista(L.map((l) => txt(l.c['EMP'])), 20), 4)
  const operacoes = grupos((l) => txt(l.c['Cliente']), lista(L.map((l) => txt(l.c['Cliente'])), 250), 20)
  /* sites e motivos: B, E..K, L/M (colunas 2, 5–11, 12–13); tipo e operação: O, R..X, Y/Z (15, 18–24, 25–26) */
  grava(sites, 10, 18, { nome: 2, aval: 5, ant: 12 }); grava(motivos, 4, 32, { nome: 2, aval: 5, ant: 12 })
  grava(tipos, 4, 18, { nome: 15, aval: 18, ant: 25 }); grava(operacoes, 20, 26, { nome: 15, aval: 18, ant: 25 })
  const mesTxt = (r: number, c: number) => { set(r, c, mesAtual === 0 ? '' : somaMes(mesAtual, -1)); set(r, c + 1, mesAtual === 0 ? '' : mesAtual) }
  mesTxt(17, 12); mesTxt(31, 12); mesTxt(17, 25); mesTxt(25, 25)

  /* categorias × sentimento (a coluna "% do total" depende da célula Q6, que está vazia na planilha → fica em branco) */
  const cats = Array.from({ length: 16 }, (_, i) => categorias[i]?.categoria)
  const catRes = cats.map((c, i) => {
    const nome = txt(c), r = 51 + i
    if (nome === '') { for (const k of [2, 5, 6, 7, 8, 9, 10]) set(r, k, ''); return { nome: '', aval: 0, pos: '' as const, neu: '' as const, neg: '' as const, nota: '' as const } }
    const a = A.filter((l) => eq(l.c['Categoria'], nome)), n = a.length
    const f = (s: string): number | '' => (n === 0 ? '' : a.filter((l) => l.c['Sentimento'] === s).length / n)
    const nota: number | '' = n === 0 ? '' : a.reduce((s, l) => s + (l.c['Nota_Num'] as number), 0) / n
    set(r, 2, nome); set(r, 5, n); set(r, 6, f('Positiva')); set(r, 7, f('Neutra')); set(r, 8, f('Negativa')); set(r, 9, nota); set(r, 10, '')
    return { nome, aval: n, pos: f('Positiva'), neu: f('Neutra'), neg: f('Negativa'), nota }
  })

  /* J · termos mais citados nos comentários (os 32 primeiros termos; ranking por menções) */
  const tl = termos.slice(0, 32).map((t) => txt(t))
  const info = tl.map((t, i) => {
    if (t === '') return { t, n: -1, neg: 0, k: -1, i }
    const m = A.filter((l) => procura(t, l.comentario)), n = m.length
    return { t, n, neg: m.filter((l) => l.c['Sentimento'] === 'Negativa').length, k: n > 0 ? n + (1000 - (i + 1)) / 100000 : -1, i }
  })
  const topo = info.filter((x) => x.k >= 0).sort((a, b) => b.k - a.k).slice(0, 15)
  const termosRes: AnaliseDetalhada['termos'] = []
  for (let i = 0; i < 15; i++) {
    const x = topo[i], r = 51 + i
    if (!x) { set(r, 12, ''); set(r, 14, ''); set(r, 15, ''); set(r, 16, ''); continue }
    const primeiro = info.find((y) => y.t.toLowerCase() === x.t.toLowerCase())!   // MATCH devolve a primeira ocorrência do termo
    const pct: number | '' = primeiro.n === 0 ? '' : primeiro.neg / primeiro.n
    set(r, 12, x.t); set(r, 14, primeiro.n); set(r, 15, ''); set(r, 16, pct)
    termosRes.push({ termo: x.t, mencoes: primeiro.n, pctNeg: pct })
  }
  return { celulas: C, notas, total, mesAnt, mesAtual, sites, tipos, operacoes, motivos, categorias: catRes.filter((c) => c.nome !== ''), termos: termosRes }
}
