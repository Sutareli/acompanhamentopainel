/**
 * C-SAT Rocco · Explorar comentários nativo: os 60 comentários mais recentes (últimas linhas da base) do recorte,
 * com filtros de categoria, sentimento e "incluir repetidos". Chaves "linha,coluna" = aba Comentários (linhas 10–69, colunas 3–11).
 */
import type { Esc } from '../motor/valores'
import { trim } from './base'
import type { Linha } from './painel'

export const TODAS = '(Todas)'
export interface FiltroComentarios { categoria: string; sentimento: string; repetidos: 'Sim' | 'Não' }
export const FILTRO_COMENTARIOS_PADRAO: FiltroComentarios = { categoria: TODAS, sentimento: '(Todos)', repetidos: 'Não' }
export interface Comentario { ordem: number; data: Esc; matricula: string; nome: string; nota: Esc; sentimento: Esc; site: Esc; operacao: Esc; categoria: Esc; comentario: string; leitura: Esc; classif: 'Manual' | 'Regra' }
export interface ComentariosResultado { celulas: Record<string, Esc>; itens: Comentario[]; total: number }

const txt = (v: Esc | undefined) => (v === null || v === undefined ? '' : String(v))
const eq = (a: Esc | undefined, b: string) => txt(a).toLowerCase() === b.toLowerCase()

export function comentarios(L: Linha[], F: FiltroComentarios, limite = 60): ComentariosResultado {
  const sel = L.map((l, i) => ({ l, i }))
    .filter(({ l }) => l.analise && (F.categoria === TODAS || eq(l.c['Categoria'], F.categoria)) && (F.sentimento === '(Todos)' || eq(l.c['Sentimento'], F.sentimento)) &&
      (F.repetidos === 'Sim' || eq(l.c['Comentario_Repetido'], 'Não')) && trim(l.comentario) !== '')
    .sort((a, b) => b.i - a.i)
  const C: Record<string, Esc> = {}
  const itens: Comentario[] = []
  for (let k = 0; k < limite; k++) {
    const r = 10 + k, x = sel[k]
    if (!x) { for (let c = 3; c <= 11; c++) C[r + ',' + c] = ''; continue }
    const c = x.l.c
    const classif: 'Manual' | 'Regra' = txt(c['Origem_Classificacao']).charAt(0).toUpperCase() === 'M' ? 'Manual' : 'Regra'
    const it: Comentario = { ordem: k + 1, data: c['Data'] ?? '', matricula: txt(c['Usuário']).trim(), nome: txt(c['Nome'] ?? c['Nome_Completo']).trim(), nota: c['Nota_Num'] ?? '', sentimento: c['Sentimento'] ?? '', site: c['NomeSite'] ?? '', operacao: c['Cliente'] ?? '', categoria: c['Categoria'] ?? '', comentario: x.l.comentario, leitura: c['Leitura_Nota_Comentario'] ?? '', classif }
    itens.push(it)
    const vals: Esc[] = [it.data, it.nota, it.sentimento, it.site, it.operacao, it.categoria, it.comentario, it.leitura, classif]
    vals.forEach((v, j) => { C[r + ',' + (3 + j)] = v })
  }
  return { celulas: C, itens, total: sel.length }
}
