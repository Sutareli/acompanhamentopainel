/** Classificação C-SAT pela nota (1 a 5), no mesmo formato da planilha:
 *  Detrator: 1 e 2 (D) · Neutro: 3 (N) · Promotor: 4 e 5 (P). */
export const COLS_CLASSIFICACAO = ['C-SAT', 'Detrator', 'Promotor', 'Neutro'] as const

export function classificarCsat(nota: unknown): { 'C-SAT': 'D' | 'N' | 'P'; Detrator: 0 | 1; Promotor: 0 | 1; Neutro: 0 | 1 } | null {
  const n = typeof nota === 'number' ? nota : Number(String(nota ?? '').trim().replace(',', '.'))
  if (!Number.isInteger(n) || n < 1 || n > 5) return null
  if (n <= 2) return { 'C-SAT': 'D', Detrator: 1, Promotor: 0, Neutro: 0 }
  if (n === 3) return { 'C-SAT': 'N', Detrator: 0, Promotor: 0, Neutro: 1 }
  return { 'C-SAT': 'P', Detrator: 0, Promotor: 1, Neutro: 0 }
}

/** Preenche as 4 colunas quando a linha veio sem elas (a exportação original do Rocco não traz). Valores já presentes são mantidos. */
export function completarClassificacao<T extends Record<string, unknown>>(linha: T): T {
  const vazio = (v: unknown) => v === null || v === undefined || String(v).trim() === ''
  if (!COLS_CLASSIFICACAO.some((c) => vazio(linha[c]))) return linha
  const cls = classificarCsat(linha['Avaliação CSAT'])
  if (!cls) return linha
  const out: Record<string, unknown> = { ...linha }
  for (const c of COLS_CLASSIFICACAO) if (vazio(out[c])) out[c] = cls[c]
  return out as T
}
