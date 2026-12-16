/**
 * Índice de Saúde do ROCCO: nota de 0 a 100 por operação e mês, com farol.
 * Pesos e limites seguem o documento "Índice de Saúde do ROCCO e critérios de sustentação" (dez/2026).
 * São uma proposta inicial: para recalibrar, mude só as constantes abaixo.
 */

export const PESOS = { Q: 0.35, A: 0.15, S: 0.2, C: 0.2, E: 0.1 } as const
export type Componente = keyof typeof PESOS
export const COMPONENTES: { k: Componente; nome: string; ajuda: string }[] = [
  { k: 'Q', nome: 'Qualidade', ajuda: 'Assertividade do mês: 95% ou mais = 100; 85% ou menos = 0; linear entre os dois.' },
  { k: 'A', nome: 'Aderência', ajuda: '% dos indicadores da operação que batem com a fonte (MIS).' },
  { k: 'S', nome: 'C-SAT', ajuda: '(notas 4 + 5) ÷ total, média das visões Performance e Executiva. Visão com menos de 20 respostas fica de fora.' },
  { k: 'C', nome: 'Chamados', ajuda: '% de chamados do mês dentro do prazo, menos 5 pontos por chamado reincidente. Mês sem chamados = 100.' },
  { k: 'E', nome: 'Engajamento', ajuda: '50 se o embaixador participou no mês + 50 se a operação foi aos Laboratórios (ou respondeu a validação).' },
]
export const MIN_RESPOSTAS_CSAT = 20
export const FAIXA_VERDE = 85
export const FAIXA_AMARELO = 70
export const TRAVA_COMPONENTE = 50

export type Fase = 'laboratorio' | 'assistida' | 'sustentacao'
export const FASE_LABEL: Record<Fase, string> = { laboratorio: 'Laboratório', assistida: 'Sustentação assistida', sustentacao: 'Sustentação' }

export interface RegistroSaude {
  cliente: string; mes: string
  assertividade: number | null; aderencia: number | null
  embaixador_participou: boolean | null; foi_aos_labs: boolean | null
  fase: Fase | null; observacao: string | null
  atualizado_em?: string; atualizado_por?: string | null
}
export interface LinhaSaude {
  cliente: string; analista_id: string | null; analista_nome: string | null
  registro: RegistroSaude | null
  csat_perf_n: number; csat_perf_prom: number; csat_exec_n: number; csat_exec_prom: number
  ch_total: number; ch_com_prazo: number; ch_no_prazo: number; ch_reincidentes: number
}
export type Farol = 'verde' | 'amarelo' | 'vermelho' | 'sem_dados'
export interface ResultadoSaude {
  notas: Record<Componente, number | null>
  indice: number | null
  farol: Farol
  completo: boolean          // todos os cinco componentes com dado
  travas: string[]           // por que o farol foi limitado
}

const lim = (v: number) => Math.max(0, Math.min(100, v))
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

export function notaQualidade(assertividade: number | null): number | null {
  const a = num(assertividade); if (a === null) return null
  return lim((a - 85) * 10)
}

export function notaCsat(l: Pick<LinhaSaude, 'csat_perf_n' | 'csat_perf_prom' | 'csat_exec_n' | 'csat_exec_prom'>): number | null {
  const visoes: number[] = []
  if (l.csat_perf_n >= MIN_RESPOSTAS_CSAT) visoes.push((l.csat_perf_prom / l.csat_perf_n) * 100)
  if (l.csat_exec_n >= MIN_RESPOSTAS_CSAT) visoes.push((l.csat_exec_prom / l.csat_exec_n) * 100)
  if (!visoes.length) return null
  return visoes.reduce((s, v) => s + v, 0) / visoes.length
}

export function notaChamados(l: Pick<LinhaSaude, 'ch_total' | 'ch_com_prazo' | 'ch_no_prazo' | 'ch_reincidentes'>): number | null {
  if (l.ch_total === 0) return 100
  if (l.ch_com_prazo === 0) return null
  return lim((l.ch_no_prazo / l.ch_com_prazo) * 100 - 5 * l.ch_reincidentes)
}

export function notaEngajamento(r: Pick<RegistroSaude, 'embaixador_participou' | 'foi_aos_labs'> | null): number | null {
  if (!r || (r.embaixador_participou == null && r.foi_aos_labs == null)) return null
  return (r.embaixador_participou ? 50 : 0) + (r.foi_aos_labs ? 50 : 0)
}

export function faixaDe(indice: number): Exclude<Farol, 'sem_dados'> {
  return indice >= FAIXA_VERDE ? 'verde' : indice >= FAIXA_AMARELO ? 'amarelo' : 'vermelho'
}

/** Calcula o índice. Sem a Qualidade (o componente principal) não há índice; com componentes faltando, os pesos se redistribuem e o resultado sai como incompleto. */
export function calcular(l: LinhaSaude): ResultadoSaude {
  const r = l.registro
  const notas: Record<Componente, number | null> = {
    Q: notaQualidade(r?.assertividade ?? null),
    A: r ? num(r.aderencia) : null,
    S: notaCsat(l),
    C: notaChamados(l),
    E: notaEngajamento(r),
  }
  const presentes = (Object.keys(PESOS) as Componente[]).filter((k) => notas[k] !== null)
  if (notas.Q === null) return { notas, indice: null, farol: 'sem_dados', completo: false, travas: [] }
  const pesoTotal = presentes.reduce((s, k) => s + PESOS[k], 0)
  const indice = Math.round(presentes.reduce((s, k) => s + PESOS[k] * (notas[k] as number), 0) / pesoTotal)
  let farol: Farol = faixaDe(indice)
  const travas: string[] = []
  if (notas.Q === 0) { farol = 'vermelho'; travas.push('Assertividade em 85% ou menos') }
  else {
    const baixos = presentes.filter((k) => (notas[k] as number) < TRAVA_COMPONENTE)
    if (baixos.length && farol === 'verde') { farol = 'amarelo' }
    if (baixos.length) travas.push(`Componente abaixo de ${TRAVA_COMPONENTE}: ${baixos.map((k) => COMPONENTES.find((c) => c.k === k)!.nome).join(', ')}`)
  }
  return { notas, indice, farol, completo: presentes.length === 5, travas }
}

/** Candidata à sustentação: verde nos 3 meses e assertividade de 95% ou mais em todos (do mais recente ao mais antigo). */
export function candidataSustentacao(meses: { r: ResultadoSaude; assertividade: number | null }[]): boolean {
  return meses.length >= 3 && meses.slice(0, 3).every((m) => m.r.farol === 'verde' && (m.assertividade ?? 0) >= 95)
}

/** Sinal de volta ao Laboratório para uma operação em sustentação. */
export function sinalDeVolta(meses: { r: ResultadoSaude; assertividade: number | null }[]): string | null {
  const [m0, m1] = meses
  if (!m0) return null
  if (m0.r.farol === 'vermelho') return 'Índice vermelho no mês'
  if (m1 && m0.r.farol === 'amarelo' && m1.r.farol === 'amarelo') return 'Amarelo em 2 meses seguidos'
  if (m1 && (m0.assertividade ?? 100) < 95 && (m1.assertividade ?? 100) < 95) return 'Assertividade abaixo de 95% em 2 meses seguidos'
  return null
}

export const FAROL_COR: Record<Farol, string> = { verde: '#36B368', amarelo: '#E0A800', vermelho: '#EA5230', sem_dados: '#94a3b8' }
export const FAROL_LABEL: Record<Farol, string> = { verde: 'Verde', amarelo: 'Amarelo', vermelho: 'Vermelho', sem_dados: 'Sem dados' }

/** Primeiro dia do mês (AAAA-MM-01) de uma data AAAA-MM-DD, e o mês anterior. */
export const inicioMes = (d: string) => d.slice(0, 7) + '-01'
export function mesAnterior(m: string, n = 1): string {
  const [a, mm] = m.split('-').map(Number)
  const t = a * 12 + (mm - 1) - n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`
}
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`
