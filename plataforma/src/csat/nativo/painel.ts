/**
 * C-SAT Rocco · Painel nativo — Bloco A: filtros, cartões por perfil (Performance, Executiva e Geral) e destaques.
 * Cada resultado leva o número da linha da coluna auxiliar AM do Painel da planilha (ex.: 3 = total de respostas de Performance),
 * o que permite conferir célula a célula com o Painel atual.
 */
import type { Esc } from '../motor/valores'
import type { Calculada } from './base'

export const TODOS = '(Todos)'
export interface Filtros {
  dataIni: number | null; dataFim: number | null
  mes: string; perfil: string; site: string; cliente: string; emp: string; superv: string; motivo: string; categoria: string; sentimento: string; nota: string
}
export const FILTROS_VAZIOS: Filtros = { dataIni: null, dataFim: null, mes: TODOS, perfil: TODOS, site: TODOS, cliente: TODOS, emp: TODOS, superv: TODOS, motivo: TODOS, categoria: TODOS, sentimento: TODOS, nota: TODOS }
export interface Parametros { meta: number; minSemana: number; z: number }
export const PARAMETROS_PADRAO: Parametros = { meta: 0.8, minSemana: 10, z: 1.96 }

export const PERFIL_PERFORMANCE = 'Performance (operadores)', PERFIL_EXECUTIVA = 'Executiva (gestores)'

/** Formato FIXED do Excel em pt-BR (milhar com ponto, decimal com vírgula; arredonda meio para longe do zero). */
export function fixed(n: number, d: number): string {
  const f = 10 ** d, s = n < 0 ? -1 : 1
  const r = (s * Math.round(Math.abs(n) * f + 1e-9)) / f
  return r.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })
}

export interface Linha { c: Calculada; usuario: string; comentario: string; analise: boolean; tendencia: boolean }

const txt = (v: Esc) => (v === null || v === undefined ? '' : String(v))
const eq = (a: Esc, b: string) => txt(a).toLowerCase() === b.toLowerCase()

/** Aplica os filtros do Painel (Filtro_Dim × Filtro_Periodo) e marca Em_Analise / Em_Tendencia. */
export function aplicarFiltros(base: { linha: Record<string, Esc> }[], calc: Calculada[], F: Filtros): Linha[] {
  return calc.map((calculada, i) => {
    const c: Calculada = { ...base[i].linha, ...calculada }
    const dim =
      (F.perfil === TODOS || eq(c['Perfil'], F.perfil)) && (F.site === TODOS || eq(c['NomeSite'], F.site)) && (F.cliente === TODOS || eq(c['Cliente'], F.cliente)) &&
      (F.emp === TODOS || eq(c['EMP'], F.emp)) && (F.superv === TODOS || eq(c['Supervisor'], F.superv)) && (F.motivo === TODOS || eq(txt(c['Motivo'] ?? ''), F.motivo)) &&
      (F.categoria === TODOS || eq(c['Categoria'], F.categoria)) && (F.sentimento === TODOS || eq(c['Sentimento'], F.sentimento)) && (F.nota === TODOS || txt(c['Nota_Num']) === F.nota)
    const dt = c['Data']
    const per = (F.dataIni === null || (typeof dt === 'number' ? dt >= F.dataIni : true)) && (F.dataFim === null || (typeof dt === 'number' ? dt <= F.dataFim : false)) && (F.mes === TODOS || eq(c['Mes_Label'], F.mes))
    const v = c['Valido'] === 1
    return { c, usuario: txt(base[i].linha['Usuário'] ?? null), comentario: txt(base[i].linha['Comentário'] ?? null), analise: v && dim && per, tendencia: v && dim }
  })
}

/** Os 44 resultados de um perfil (ou do conjunto todo), na ordem das linhas da coluna AM (primeira = `linha0`). */
export function blocoPerfil(L: Linha[], perfil: string | null, P: Parametros, linha0: number): Record<number, Esc> {
  const R: Record<number, Esc> = {}
  const set = (i: number, v: Esc) => { R[linha0 + i] = v }
  const dePerfil = (l: Linha) => perfil === null || eq(l.c['Perfil'], perfil)
  const A = L.filter((l) => l.analise && dePerfil(l)), T = L.filter((l) => l.tendencia && dePerfil(l))
  const sent = (a: Linha[], s: string) => a.filter((l) => l.c['Sentimento'] === s).length
  const total = A.length, pos = sent(A, 'Positiva'), neu = sent(A, 'Neutra'), neg = sent(A, 'Negativa')
  set(0, total); set(1, pos); set(2, neu); set(3, neg)
  set(4, total === 0 ? '–' : pos / total); set(5, total === 0 ? '–' : neg / total)
  const media = (a: Linha[]) => a.reduce((s, l) => s + (l.c['Nota_Num'] as number), 0) / a.length
  set(6, total === 0 ? '–' : media(A))
  const cont = new Map<string, number>(); A.forEach((l) => cont.set(l.usuario.toLowerCase(), (cont.get(l.usuario.toLowerCase()) ?? 0) + 1))
  let unicos = 0; A.forEach((l) => { unicos += 1 / cont.get(l.usuario.toLowerCase())! })
  set(7, unicos)
  const sem = T.reduce((m, l) => (typeof l.c['Semana_Inicio'] === 'number' && (l.c['Semana_Inicio'] as number) > m ? (l.c['Semana_Inicio'] as number) : m), -Infinity)
  const s0 = sem === -Infinity ? 0 : sem
  set(8, s0)
  const na = (d: number) => T.filter((l) => l.c['Semana_Inicio'] === s0 - d)
  const w0 = na(0), w1 = na(7)
  set(9, w0.length); set(10, w1.length)
  set(11, sent(w0, 'Positiva')); set(12, sent(w1, 'Positiva')); set(13, sent(w0, 'Negativa')); set(14, sent(w1, 'Negativa'))
  const a0: Esc = w0.length === 0 ? '' : media(w0), a1: Esc = w1.length === 0 ? '' : media(w1)
  set(15, a0); set(16, a1)
  const ok2 = w0.length > 0 && w1.length > 0
  set(17, ok2); set(18, w0.length); set(19, w1.length); set(20, ok2)
  const n0 = w0.length, n1 = w1.length, p0 = sent(w0, 'Positiva'), p1 = sent(w1, 'Positiva')
  let z = 0
  if (ok2) { const pp = (p0 + p1) / (n0 + n1); const zz = (p0 / n0 - p1 / n1) / Math.sqrt(pp * (1 - pp) * (1 / n0 + 1 / n1)); z = Number.isFinite(zz) ? zz : 0 }
  set(21, z)
  const sig = Math.min(n0, n1) < P.minSemana ? 'amostra pequena' : Math.abs(z) >= P.z ? 'significativo' : 'não conclusivo'
  set(22, sig)
  const dN: Esc = ok2 ? n0 / n1 - 1 : '', dC: Esc = ok2 ? (p0 / n0 - p1 / n1) * 100 : ''
  const dNota: Esc = a0 === '' || a1 === '' ? '' : (a0 as number) - (a1 as number)
  const dNeg: Esc = ok2 ? (sent(w0, 'Negativa') / n0 - sent(w1, 'Negativa') / n1) * 100 : ''
  set(23, dN); set(24, dC); set(25, dNota); set(26, dNeg)
  const seta = (v: number) => (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '● ')
  const SEM = 'sem semana anterior'
  /** três variantes (positiva, negativa, neutra) como nas três formas sobrepostas do Painel */
  const trio = (i: number, v: Esc, dec: number, esc: number, sufixo: string, ordem: 'pos-neg' | 'neg-pos') => {
    const f = (x: number) => seta(x) + fixed(Math.abs(x) * esc, dec) + sufixo
    const [a, b] = ordem === 'pos-neg' ? [1, -1] : [-1, 1]
    set(i, v === '' ? '' : (v as number) * a > 0 ? f(v as number) : '')
    set(i + 1, v === '' ? '' : (v as number) * b > 0 ? f(v as number) : '')
    set(i + 2, v === '' ? '● ' + SEM : v === 0 ? f(0) : '')
  }
  trio(27, dN, 0, 100, '% vs semana anterior', 'pos-neg')
  trio(30, dC, 1, 1, ' p.p. · ' + sig, 'pos-neg')
  trio(33, dNota, 2, 1, ' vs semana anterior', 'pos-neg')
  trio(36, dNeg, 1, 1, ' p.p. vs semana anterior', 'neg-pos')
  set(39, total === 0 ? '' : fixed(total / Math.max(1, unicos), 2) + ' avaliações por pessoa')
  const destaque = (cond: (l: Linha) => boolean) => {
    const achou = A.filter((l) => cond(l) && eq(l.c['Comentario_Repetido'], 'Não') && l.comentario.trim().replace(/ {2,}/g, ' ').length > 12)
    return achou.length ? '"' + txt(achou[achou.length - 1].comentario).slice(0, 160) + '"' : 'Sem comentário deste tipo no recorte.'
  }
  set(40, destaque((l) => eq(l.c['Sentimento'], 'Positiva') && eq(l.c['Tipo_Comentario'], 'Elogio')))
  set(41, destaque((l) => eq(l.c['Sentimento'], 'Neutra') && !eq(l.c['Tipo_Comentario'], 'Sem conteúdo')))
  set(42, destaque((l) => eq(l.c['Sentimento'], 'Negativa') && eq(l.c['Tipo_Comentario'], 'Reclamação')))
  return R
}

export interface PainelA { performance: Record<number, Esc>; executiva: Record<number, Esc>; geral: Record<number, Esc> }
export function painelA(L: Linha[], P: Parametros): PainelA {
  return { performance: blocoPerfil(L, PERFIL_PERFORMANCE, P, 3), executiva: blocoPerfil(L, PERFIL_EXECUTIVA, P, 47), geral: blocoPerfil(L, null, P, 91) }
}

/* ───────────── Bloco B: distribuição das notas, C-SAT por motivo e evolução semanal ───────────── */
export interface Semana { inicio: number; rotulo: string }
export interface PainelB {
  /** % das respostas por nota 1–5, por perfil */
  notas: { performance: number[]; executiva: number[] }
  /** os três primeiros motivos (ordem alfabética) e o C-SAT de cada um por perfil */
  motivos: { nomes: string[]; performance: number[]; executiva: number[] }
  /** até 12 semanas (a janela termina na última semana com dados) e o C-SAT de cada uma (null = sem avaliações) */
  semanas: Semana[]
  evolucao: { performance: (number | null)[]; executiva: (number | null)[]; geral: (number | null)[] }
  /** textos "C-SAT por semana · N semana(s) com dados" (linhas 46, 90 e 134 da coluna AM) */
  legendas: { performance: string; executiva: string; geral: string }  // geral repete a contagem da série Executiva (BP5:BP16), como na planilha
}
const p2 = (n: number) => String(n).padStart(2, '0')
export function painelB(L: Linha[], A: PainelA, serialParaDM: (s: number) => string): PainelB {
  const perfis: [string, 'performance' | 'executiva'][] = [[PERFIL_PERFORMANCE, 'performance'], [PERFIL_EXECUTIVA, 'executiva']]
  const analise = (p: string | null) => L.filter((l) => l.analise && (p === null || eq(l.c['Perfil'], p)))
  const notas = {} as PainelB['notas'], motivosPerfil = {} as { performance: number[]; executiva: number[] }
  const distintos = [...new Set(L.map((l) => txt(l.c['Motivo'] ?? '')).filter((m) => m !== ''))]
  const porMinus = new Map<string, string>(); distintos.forEach((m) => { if (!porMinus.has(m.toLowerCase())) porMinus.set(m.toLowerCase(), m) })
  const nomes = [...porMinus.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')).slice(0, 3)
  for (const [p, k] of perfis) {
    const a = analise(p)
    notas[k] = [1, 2, 3, 4, 5].map((n) => (a.length === 0 ? 0 : a.filter((l) => l.c['Nota_Num'] === n).length / a.length))
    motivosPerfil[k] = nomes.map((m) => { const x = a.filter((l) => eq(l.c['Motivo'] ?? '', m)); return x.length === 0 ? 0 : x.filter((l) => l.c['Sentimento'] === 'Positiva').length / x.length })
  }
  /* semanas */
  const T = L.filter((l) => l.tendencia)
  const sems = T.map((l) => l.c['Semana_Inicio']).filter((x): x is number => typeof x === 'number')
  const ultima = sems.length ? Math.max(...sems) : 0, primeira = sems.length ? Math.min(...sems) : 0
  const nSem = ultima === 0 ? 0 : (ultima - primeira) / 7 + 1
  const ini = nSem > 12 ? ultima - 77 : primeira
  const semanas: Semana[] = []
  if (ultima !== 0) for (let k = 0; k < 12; k++) { const s = ini + 7 * k; if (s <= ultima) semanas.push({ inicio: s, rotulo: serialParaDM(s) }) }
  const serie = (p: string | null) => semanas.map((w) => {
    const x = T.filter((l) => (p === null || eq(l.c['Perfil'], p)) && l.c['Semana_Inicio'] === w.inicio)
    return x.length === 0 ? null : x.filter((l) => l.c['Sentimento'] === 'Positiva').length / x.length
  })
  const evolucao = { performance: serie(PERFIL_PERFORMANCE), executiva: serie(PERFIL_EXECUTIVA), geral: serie(null) }
  const leg = (total: Esc, s: (number | null)[]) => (total === 0 ? 'Sem avaliações deste perfil no recorte' : 'C-SAT por semana · ' + s.filter((x) => x !== null).length + ' semana(s) com dados')
  void p2
  return { notas, motivos: { nomes, ...motivosPerfil }, semanas, evolucao, legendas: { performance: leg(A.performance[3], evolucao.performance), executiva: leg(A.executiva[47], evolucao.executiva), geral: leg(A.geral[91], evolucao.executiva) } }
}
