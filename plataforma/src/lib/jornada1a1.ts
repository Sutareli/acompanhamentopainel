/**
 * Jornada 1:1 — metodologia mensal de acompanhamento dos analistas (regras puras, sem rede).
 *
 * Cada mês é um ciclo com 4 etapas. O "Ajustar" de um mês gera os focos que abrem o "Planejar" do mês seguinte,
 * então o método se sustenta sozinho, independente de quem conduz.
 */

export type EtapaN = 1 | 2 | 3 | 4
export type TipoItem = 'nota' | 'oportunidade' | 'acao' | 'insight' | 'foco' | 'imagem'
export type Periodo = { ini: string; fim: string }
export type Datas = Partial<Record<'1' | '2' | '3' | '4', Periodo>>
export type Resultado = 'melhorou' | 'manteve' | 'piorou'

export interface EtapaDef {
  n: EtapaN; nome: string; titulo: string; quem: string; cor: string; claro: string
  objetivo: string; roteiro: string[]; tipos: TipoItem[]
}

export const ETAPAS_1A1: EtapaDef[] = [
  {
    n: 1, nome: 'Planejar', titulo: 'Leitura do C-SAT e escolha dos alvos', quem: 'Gestor e analista, juntos', cor: '#4f46b5', claro: '#eeedfb',
    objetivo: '1ª semana do mês. Gestor e analista leem juntos o C-SAT fechado do mês anterior, conferem se os focos do ciclo passado foram tratados e escolhem as oportunidades que o analista vai atacar na operação.',
    roteiro: ['Os focos combinados no mês passado foram tratados?', 'Quais operações puxaram o C-SAT para baixo, e por quê?', 'Quais oportunidades os dados mostram?', 'O que o analista vai atacar na operação este mês?'],
    tipos: ['oportunidade', 'nota', 'acao', 'imagem'],
  },
  {
    n: 2, nome: 'Executar', titulo: 'Atuação na operação', quem: 'Analista', cor: '#0e7c86', claro: '#e6f4f5',
    objetivo: '2ª semana. O analista vai até a operação para tratar as oportunidades escolhidas, conversa com supervisão e operadores e registra o que encontrar de novo.',
    roteiro: ['Com quem conversou na operação?', 'O que já conseguiu resolver?', 'O que descobriu que não aparecia nos dados?', 'Precisa de apoio em algo?'],
    tipos: ['nota', 'acao', 'imagem'],
  },
  {
    n: 3, nome: 'Checar', titulo: 'Devolutiva do analista', quem: 'Analista apresenta ao gestor', cor: '#b4540a', claro: '#fbf0e6',
    objetivo: '3ª semana. O analista conta o que fez, o que mudou e o que descobriu na operação. Juntos, vocês decidem o que ajustar até o fim do mês.',
    roteiro: ['O que mudou na operação?', 'Quais insights o analista trouxe?', 'O que não funcionou, e por quê?', 'O que ainda depende de outras áreas?'],
    tipos: ['insight', 'nota', 'acao', 'imagem'],
  },
  {
    n: 4, nome: 'Ajustar', titulo: 'Resultado e próximos focos', quem: 'Gestor e analista, juntos', cor: '#2f7a4d', claro: '#e8f3ec',
    objetivo: 'Última semana. Vocês comparam o C-SAT do mês com o anterior, avaliam se houve melhora e definem os focos do próximo mês, que abrem automaticamente o próximo ciclo.',
    roteiro: ['O C-SAT melhorou, manteve ou piorou?', 'O que explica o resultado?', 'O que vale manter no próximo mês?', 'Quais são os focos do próximo mês?'],
    tipos: ['foco', 'nota', 'imagem'],
  },
]

export const TIPO_INFO: Record<TipoItem, { label: string; cor: string; fundo: string }> = {
  nota: { label: 'Anotação', cor: '#4a5078', fundo: '#f1f2f7' },
  oportunidade: { label: 'Oportunidade', cor: '#4f46b5', fundo: '#eeedfb' },
  acao: { label: 'Ação', cor: '#0e7c86', fundo: '#e6f4f5' },
  insight: { label: 'Insight', cor: '#b4540a', fundo: '#fbf0e6' },
  foco: { label: 'Foco do próximo mês', cor: '#2f7a4d', fundo: '#e8f3ec' },
  imagem: { label: 'Imagem', cor: '#4a5078', fundo: '#f1f2f7' },
}

export const RESULTADO_INFO: Record<Resultado, { label: string; cor: string }> = {
  melhorou: { label: 'Melhorou', cor: '#2f7a4d' },
  manteve: { label: 'Manteve', cor: '#8a6d1d' },
  piorou: { label: 'Piorou', cor: '#b42318' },
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** 1º dia do mês de uma data AAAA-MM-DD. */
export const inicioMes = (d: string) => d.slice(0, 8) + '01'
export const diasNoMes = (mes: string) => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate()
export const fimMes = (mes: string) => mes.slice(0, 8) + String(diasNoMes(mes)).padStart(2, '0')
export function somarMeses(mes: string, n: number) {
  const d = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 1 + n, 1))
  return d.toISOString().slice(0, 10)
}
export const nomeMes = (mes: string) => MESES[+mes.slice(5, 7) - 1] + ' ' + mes.slice(0, 4)
export const nomeMesCurto = (mes: string) => MESES[+mes.slice(5, 7) - 1].slice(0, 3)
export const dataBR = (d?: string | null) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '—')

/** Datas padrão: 1ª semana Planejar (1–7), 2ª Executar (8–14), 3ª Checar (15–21), resto Ajustar. */
export function datasPadrao(mes: string): Required<Datas> {
  const m = mes.slice(0, 8), d = (n: number) => m + String(n).padStart(2, '0')
  return { 1: { ini: d(1), fim: d(7) }, 2: { ini: d(8), fim: d(14) }, 3: { ini: d(15), fim: d(21) }, 4: { ini: d(22), fim: fimMes(mes) } } as Required<Datas>
}
export const datasDoCiclo = (mes: string, datas?: Datas | null): Required<Datas> => ({ ...datasPadrao(mes), ...(datas || {}) })

/** Em que etapa do calendário está o dia (0 = antes do ciclo, 5 = depois). */
export function etapaDoDia(mes: string, datas: Datas | null | undefined, dia: string): number {
  const D = datasDoCiclo(mes, datas)
  if (dia < D[1].ini) return 0
  for (const n of [1, 2, 3, 4] as const) if (dia <= D[n].fim) return n
  return 5
}

/**
 * Posição do "hoje" na linha (0 a 1), com as 4 etapas ocupando faixas iguais na tela,
 * para a linha não ficar desproporcional quando uma etapa dura mais dias que outra.
 */
export function posicaoHoje(mes: string, datas: Datas | null | undefined, dia: string): number {
  const D = datasDoCiclo(mes, datas)
  if (dia < D[1].ini) return 0
  if (dia > D[4].fim) return 1
  for (const n of [1, 2, 3, 4] as const) {
    const { ini, fim } = D[n]
    if (dia <= fim) {
      const tot = dif(ini, fim) + 1, pas = Math.max(0, dif(ini, dia)) + 0.5
      return (n - 1) / 4 + Math.min(1, pas / tot) / 4
    }
  }
  return 1
}
const dif = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000)

/** Valida as datas: cada etapa com início ≤ fim e começando depois da anterior. Devolve a mensagem de erro ou null. */
export function validarDatas(D: Datas): string | null {
  let ant = ''
  for (const n of [1, 2, 3, 4] as const) {
    const p = D[String(n) as '1']; if (!p) continue
    if (!p.ini || !p.fim) return `Informe início e fim da etapa ${n}.`
    if (p.ini > p.fim) return `Na etapa ${n}, o início está depois do fim.`
    if (ant && p.ini <= ant) return `A etapa ${n} precisa começar depois do fim da etapa ${n - 1}.`
    ant = p.fim
  }
  return null
}

/** Status de uma etapa para a linha do tempo. */
export function statusEtapa(n: EtapaN, etapasOk: number[], etapaHoje: number): 'concluida' | 'atual' | 'atrasada' | 'proxima' {
  if (etapasOk.includes(n)) return 'concluida'
  if (etapaHoje === n) return 'atual'
  if (etapaHoje > n) return 'atrasada'
  return 'proxima'
}

/* C-SAT da carteira do analista (a partir de cockpit_csat: n = respostas, prom = promotoras). */
export type CsatCliente = { cliente: string; analista_id: string | null; n: number; prom: number }
export type CsatCarteira = { n: number; prom: number; pct: number | null; clientes: { cliente: string; n: number; pct: number | null }[] }
export function csatDaCarteira(clientes: CsatCliente[] | null | undefined, analistaId: string): CsatCarteira {
  const meus = (clientes || []).filter((c) => c.analista_id === analistaId)
  const n = meus.reduce((s, c) => s + c.n, 0), prom = meus.reduce((s, c) => s + c.prom, 0)
  return {
    n, prom, pct: n ? (prom / n) * 100 : null,
    clientes: meus.map((c) => ({ cliente: c.cliente, n: c.n, pct: c.n ? (c.prom / c.n) * 100 : null })).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999)),
  }
}
/** Sugestão de resultado pela variação do C-SAT (±1 p.p. conta como "manteve"). */
export function sugerirResultado(antes: number | null, depois: number | null): Resultado | null {
  if (antes == null || depois == null) return null
  const d = depois - antes
  return d >= 1 ? 'melhorou' : d <= -1 ? 'piorou' : 'manteve'
}
export const fmtPct = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(1).replace('.', ',') + '%')

/* ---------- Apresentação do trabalho numa operação ---------- */
export const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Sugere a operação citada no texto (o nome mais longo da carteira que aparece como palavra inteira). */
export function sugerirOperacao(texto: string, carteira: string[]): string | null {
  const t = ' ' + normalizar(texto).replace(/[^a-z0-9]+/g, ' ') + ' '
  let melhor: string | null = null
  for (const c of carteira) {
    const n = normalizar(c).replace(/[^a-z0-9]+/g, ' ').trim()
    if (n.length >= 2 && t.includes(' ' + n + ' ') && (!melhor || n.length > normalizar(melhor).length)) melhor = c
  }
  return melhor
}

/** Meses (1º dia) de ini até fim, inclusive. */
export function mesesEntre(ini: string, fim: string): string[] {
  const r: string[] = []
  for (let m = inicioMes(ini); m <= inicioMes(fim) && r.length < 36; m = somarMeses(m, 1)) r.push(m)
  return r
}

/** C-SAT somado das operações escolhidas (comparação sem acento/maiúsculas). */
export function csatOperacoes(clientes: CsatCliente[] | null | undefined, ops: string[]) {
  const alvo = new Set(ops.map(normalizar))
  const sel = (clientes || []).filter((c) => alvo.has(normalizar(c.cliente)))
  const n = sel.reduce((s, c) => s + c.n, 0), prom = sel.reduce((s, c) => s + c.prom, 0)
  return { n, prom, pct: n ? (prom / n) * 100 : null }
}

/** O registro é de alguma das operações escolhidas? */
/** Marca de registro que vale para todas as operações da carteira (aparece na apresentação de qualquer operação). */
export const OPERACAO_TODAS = 'Todos'
export const daOperacao = (cliente: string | null | undefined, ops: string[]) => !!cliente && (cliente === OPERACAO_TODAS || ops.some((o) => normalizar(o) === normalizar(cliente)))

/** Período por extenso: "outubro a dezembro de 2026" / "novembro de 2026 a janeiro de 2027". */
export function periodoExtenso(ini: string, fim: string) {
  const a = nomeMes(ini), b = nomeMes(fim)
  if (ini === fim) return a
  return ini.slice(0, 4) === fim.slice(0, 4) ? `${a.split(' ')[0]} a ${b}` : `${a} a ${b}`
}
