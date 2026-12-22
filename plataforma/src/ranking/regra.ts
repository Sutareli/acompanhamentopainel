/**
 * Regra do ranking de analistas (sem rede; testável em node).
 * Nota de 0 a 100 = média ponderada de quatro pilares; cada um vale 0 no piso (metade da meta) e 100 na meta.
 * A meta é um número fixo, igual para todos. Pilar sem amostra mínima sai da conta e o peso é redistribuído;
 * se os pilares medidos somarem menos que a cobertura mínima dos pesos, a pessoa fica sem nota.
 */
export type Chave = 'csat' | 'entregas' | 'chamados' | 'jornada'
export const PILARES: { k: Chave; nome: string; dica: string; unid: [string, string]; cor: string }[] = [
  { k: 'csat', nome: 'Cliente', dica: 'C-SAT dos operadores da carteira', unid: ['avaliação', 'avaliações'], cor: '#3C008C' },
  { k: 'entregas', nome: 'Entregas', dica: 'Tarefas avulsas no prazo', unid: ['tarefa', 'tarefas'], cor: '#8A42FF' },
  { k: 'chamados', nome: 'Chamados', dica: 'Chamados da carteira no prazo', unid: ['chamado', 'chamados'], cor: '#007A99' },
  { k: 'jornada', nome: 'Jornada', dica: 'Dias úteis com jornada registrada', unid: ['dia útil', 'dias úteis'], cor: '#B79CF0' },
]
type PorPilar = Record<Chave, number>
export type Regra = { peso: PorPilar; meta: PorPilar; min: PorPilar; cobertura: number }
export const REGRA: Regra = {
  peso: { csat: 50, entregas: 20, chamados: 15, jornada: 15 },
  meta: { csat: 85, entregas: 95, chamados: 90, jornada: 95 },
  min: { csat: 10, entregas: 5, chamados: 5, jornada: 3 },
  cobertura: 75,
}
const lim = (v: unknown, max: number, padrao: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : padrao)
/** Aceita o que veio do banco (null, incompleto ou fora de faixa) e devolve uma regra válida. */
export function lerRegra(x: unknown): Regra {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<Record<keyof Regra, unknown>>
  const g = (c: 'peso' | 'meta' | 'min', max: number) => Object.fromEntries(PILARES.map(({ k }) => [k, lim((o[c] as PorPilar | undefined)?.[k], max, REGRA[c][k])])) as PorPilar
  return { peso: g('peso', 100), meta: g('meta', 100), min: g('min', 9999), cobertura: lim(o.cobertura, 100, REGRA.cobertura) }
}

export type Medida = { n: number; ok: number }
export type Pessoa = { id: string; nome: string; temCarteira: boolean; m: Record<Chave, Medida> }
/** valor = % bruto; pts = 0 a 100 no pilar; max = quanto o pilar pode somar na nota; ganho = quanto somou. null = sem amostra. */
export type Pilar = Medida & { valor: number | null; pts: number | null; max: number; ganho: number }
export type Linha = Pessoa & { p: Record<Chave, Pilar>; nota: number | null; pos: number | null }

export const pontos = (valor: number, meta: number) => (meta > 0 ? Math.max(0, Math.min(1, (valor - meta / 2) / (meta / 2))) * 100 : 100)

export function calcular(pessoas: Pessoa[], r: Regra): Linha[] {
  const total = PILARES.reduce((a, { k }) => a + r.peso[k], 0)
  const linhas = pessoas.map((x): Linha => {
    const p = {} as Record<Chave, Pilar>
    for (const { k } of PILARES) {
      const { n, ok } = x.m[k], valor = n > 0 && n >= r.min[k] ? Math.max(0, Math.min(100, (ok / n) * 100)) : null
      p[k] = { n, ok, valor, pts: valor === null ? null : pontos(valor, r.meta[k]), max: 0, ganho: 0 }
    }
    const medido = PILARES.reduce((a, { k }) => a + (p[k].pts === null ? 0 : r.peso[k]), 0)
    if (medido > 0) for (const { k } of PILARES) if (p[k].pts !== null) { p[k].max = (r.peso[k] / medido) * 100; p[k].ganho = (p[k].max * p[k].pts!) / 100 }
    const temNota = medido > 0 && (medido / total) * 100 + 1e-9 >= r.cobertura
    return { ...x, p, nota: temNota ? PILARES.reduce((a, { k }) => a + p[k].ganho, 0) : null, pos: null }
  })
  linhas.sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR'))
  linhas.forEach((l, i) => { if (l.nota !== null) l.pos = i + 1 })
  return linhas
}
/** Quem aparece na lista: pela nota geral ou pelo resultado de um pilar. */
export function ordenarPor(linhas: Linha[], por: Chave | null): Linha[] {
  if (!por) return linhas.filter((l) => l.nota !== null)
  return linhas.filter((l) => l.p[por].valor !== null).sort((a, b) => b.p[por].valor! - a.p[por].valor! || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export const NIVEIS = [
  { min: 90, nome: 'Referência', img: 'foguete', faixa: '90 pontos ou mais' },
  { min: 75, nome: 'Em alta', img: 'festivo', faixa: 'de 75 a 89 pontos' },
  { min: 60, nome: 'No ritmo', img: 'feliz', faixa: 'de 60 a 74 pontos' },
  { min: 0, nome: 'Em construção', img: 'nerd', faixa: 'até 59 pontos' },
]
export const nivel = (nota: number) => NIVEIS.find((n) => Math.round(nota) >= n.min) ?? NIVEIS[3]

/** Ações com maior efeito na nota: concluir vencidas (recupera na hora) e melhorar o pilar que mais tira pontos entre C-SAT e chamados. */
export type Passo = { texto: string; ganho: number; pos: number | null }
export function proximosPassos(l: Linha, linhas: Linha[], r: Regra): Passo[] {
  if (l.nota === null) return []
  const nota = l.nota, out: Passo[] = []
  const efeito = (k: Chave, n: number, ok: number, texto: string) => {
    const ganho = (l.p[k].max * (pontos((ok / n) * 100, r.meta[k]) - l.p[k].pts!)) / 100
    if (ganho < 0.1) return
    const pos = 1 + linhas.filter((o) => o.id !== l.id && o.nota !== null && o.nota > nota + ganho).length
    out.push({ texto, ganho, pos: l.pos !== null && pos < l.pos ? pos : null })
  }
  const e = l.p.entregas
  if (e.pts !== null && e.pts < 99.9) {
    const q = Math.min(e.n - e.ok, Math.max(1, Math.ceil((r.meta.entregas / 100) * e.n - e.ok - 1e-9)))
    if (q > 0) efeito('entregas', e.n, e.ok + q, q === 1 ? 'Concluir uma tarefa vencida' : `Concluir ${q} tarefas vencidas`)
  }
  const pior = (['csat', 'chamados'] as const).filter((k) => l.p[k].pts !== null && l.p[k].pts! < 99.9).sort((a, b) => l.p[b].max - l.p[b].ganho - (l.p[a].max - l.p[a].ganho))[0]
  if (pior === 'csat') efeito('csat', l.p.csat.n + 10, l.p.csat.ok + 10, 'Receber nota 4 ou 5 nas próximas 10 avaliações')
  if (pior === 'chamados') efeito('chamados', l.p.chamados.n + 5, l.p.chamados.ok + 5, 'Fechar no prazo os próximos 5 chamados')
  return out
}
/** Por que a pessoa não tem nota (ou não aparece no pilar). */
export function faltas(l: Linha, r: Regra, por: Chave | null): string[] {
  const out: string[] = []
  const alvo = PILARES.filter(({ k }) => l.p[k].valor === null && (por ? k === por : r.peso[k] > 0))
  if (!l.temCarteira && alvo.some(({ k }) => k === 'csat' || k === 'chamados')) out.push('Sem clientes na carteira.')
  for (const { k, nome, unid } of alvo) {
    if (!l.temCarteira && (k === 'csat' || k === 'chamados')) continue
    const q = Math.max(1, r.min[k] - l.p[k].n)
    out.push(`${q === 1 ? 'Falta' : 'Faltam'} ${q} ${unid[q === 1 ? 0 : 1]} para medir ${nome.toLowerCase()}.`)
  }
  return out
}

/** Meses do ranking, do mais antigo ao atual. Começa em nov/2026, quando a plataforma passou a registrar a jornada. */
export const PRIMEIRO_MES = '2026-11'
export function meses(hoje: string, max = 6): string[] {
  const out: string[] = []
  let [a, m] = PRIMEIRO_MES.split('-').map(Number)
  for (const fim = hoje.slice(0, 7); ; m === 12 ? (a++, m = 1) : m++) { const x = `${a}-${String(m).padStart(2, '0')}`; if (x > fim) break; out.push(x) }
  return out.slice(-max)
}
export function limitesDoMes(mes: string, hoje: string): [string, string] {
  const [a, m] = mes.split('-').map(Number), fim = `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`
  return [mes + '-01', fim > hoje ? hoje : fim]
}
export const mesAnterior = (mes: string): string | null => {
  if (mes <= PRIMEIRO_MES) return null
  const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const nomeMes = (mes: string) => NOMES[+mes.slice(5) - 1]
