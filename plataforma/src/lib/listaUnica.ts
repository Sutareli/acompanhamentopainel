/** Regras puras do To do unificado (sem rede; testável em node). */
import { addDays, Crit, Micro, StatusGeral, TZ } from './rules'

export type Unidades = Pick<Micro, 'quantidade' | 'a_iniciar' | 'em_andamento' | 'concluido' | 'cancelado'>
export interface TarefaDia {
  id: string; block_id: string; descricao: string; ordem: number; concluida: boolean; concluida_em: string | null
  fixa_id: string | null; pontual: boolean; recorrente_id: string | null; micro_id: string | null
}
/** Linha da lista: uma entrega (micro) ou uma tarefa do dia que não é entrega (rotina, fixa, só hoje). */
export interface Item { chave: string; texto: string; micro: Micro | null; tarefa: TarefaDia | null; feita: boolean; cancelada: boolean; prazo: string; fim: string | null }

const diaLocal = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })
export const encerrada = (m: Unidades) => m.a_iniciar + m.em_andamento === 0
export const concluida = (m: Unidades) => encerrada(m) && m.concluido > 0
/** Dia em que a entrega foi encerrada. Registros anteriores à lista única não guardavam a data: vale o prazo. */
export const diaFim = (m: Micro) => (encerrada(m) ? (m.concluido_em ? diaLocal(m.concluido_em) : m.data_target) : null)

const deMicro = (m: Micro): Item => ({ chave: 'm' + m.id, texto: m.demanda, micro: m, tarefa: null, feita: concluida(m), cancelada: m.status_geral === 'cancelado', prazo: m.data_target || '', fim: diaFim(m) })
/** Junta entregas da pessoa e tarefas do dia. Tarefa ligada a uma entrega aparece uma vez só (pela entrega). */
export function montarItens(micros: Micro[], tarefas: TarefaDia[], hoje: string): Item[] {
  const ids = new Set(micros.map((m) => m.id))
  return [
    ...micros.filter((m) => m.tipo_projeto === 'micro').map(deMicro),
    ...tarefas.filter((t) => !t.micro_id || !ids.has(t.micro_id)).map((t): Item => ({ chave: 't' + t.id, texto: t.descricao, micro: null, tarefa: t, feita: t.concluida, cancelada: false, prazo: hoje, fim: t.concluida ? hoje : null })),
  ]
}
export const fechado = (i: Item) => i.feita || i.cancelada
export const atrasado = (i: Item, hoje: string) => !fechado(i) && i.prazo < hoje
export type Aba = 'hoje' | 'prox' | 'ok'
export const naAba = (i: Item, aba: Aba, hoje: string) =>
  aba === 'hoje' ? (fechado(i) ? i.fim === hoje : i.prazo <= hoje) : aba === 'prox' ? !fechado(i) && i.prazo > hoje : fechado(i)
export const ehEntrega = (i: Item) => !!i.micro && !i.micro.rotina

const PESO: Record<Crit, number> = { alta: 0, media: 1, baixa: 2, recorrente: 3 }
const peso = (i: Item) => PESO[i.micro?.criticidade || 'media']
const quandoFechou = (i: Item) => i.micro?.concluido_em || i.tarefa?.concluida_em || i.fim || ''
/** Atrasadas primeiro, depois prazo e prioridade; as encerradas descem, da mais recente para a mais antiga. */
export const ordenar = (hoje: string) => (a: Item, b: Item) =>
  Number(fechado(a)) - Number(fechado(b)) ||
  (fechado(a) ? quandoFechou(b).localeCompare(quandoFechou(a)) : Number(atrasado(b, hoje)) - Number(atrasado(a, hoje)) || a.prazo.localeCompare(b.prazo) || peso(a) - peso(b)) ||
  a.chave.localeCompare(b.chave)

export function resumoDia(itens: Item[], hoje: string) {
  const dia = itens.filter((i) => naAba(i, 'hoje', hoje) && !i.cancelada), feitas = dia.filter((i) => i.feita).length
  return {
    total: dia.length, feitas, pendentes: dia.length - feitas, pct: dia.length ? Math.round((feitas / dia.length) * 100) : 0,
    atrasadas: itens.filter((i) => atrasado(i, hoje)).length,
    entregasMes: itens.filter((i) => ehEntrega(i) && i.feita && !!i.fim && i.fim.slice(0, 7) === hoje.slice(0, 7)).length,
  }
}

// ---------- andamento e quantidade ----------
const un = (q: number, a: number, e: number, c: number, x: number): Unidades => ({ quantidade: q, a_iniciar: a, em_andamento: e, concluido: c, cancelado: x })
/** Unidades ao escolher um andamento. Devolve null quando a escolha não faz sentido (ex.: "com cancelamentos" sem nada feito). */
export function paraStatus(m: Unidades, s: StatusGeral): Unidades | null {
  const q = m.quantidade
  if (s === 'a_iniciar') return un(q, q, 0, 0, 0)
  if (s === 'concluido') return un(q, 0, 0, q, 0)
  if (s === 'cancelado') return un(q, 0, 0, 0, q)
  if (s === 'em_andamento') { const c = Math.min(m.concluido, q - 1); return un(q, 0, q - c, c, 0) }
  return m.concluido > 0 && m.concluido < q ? un(q, 0, 0, m.concluido, q - m.concluido) : null
}
/** Marcar como feita: conclui o que falta e preserva o que já foi cancelado. */
export const concluir = (m: Unidades): Unidades => (m.cancelado === m.quantidade ? un(m.quantidade, 0, 0, m.quantidade, 0) : un(m.quantidade, 0, 0, m.quantidade - m.cancelado, m.cancelado))
export function comFeitas(m: Unidades, n: number): Unidades {
  const max = m.quantidade - m.cancelado, c = Math.max(0, Math.min(max, Math.floor(n) || 0)), resto = max - c
  return un(m.quantidade, c === 0 ? resto : 0, c === 0 ? 0 : resto, c, m.cancelado)
}
export function comQuantidade(m: Unidades, n: number): Unidades {
  const q = Math.max(1, Math.floor(n) || 1)
  if (m.cancelado === m.quantidade) return un(q, 0, 0, 0, q)
  if (m.concluido === m.quantidade) return un(q, 0, 0, q, 0)
  const x = Math.min(m.cancelado, q - 1)
  return comFeitas(un(q, 0, 0, 0, x), m.concluido)
}

// ---------- aviso de repetida ----------
const VAZIAS = /^(dos?|das?|para|com|que|uma?|meus?|minhas?|por|sobre|the|nos?|nas?|os|as|ao|de|e|o|a)$/
export const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const palavras = (s: string) => new Set(semAcento(s).split(/[^a-z0-9]+/).filter((w) => w && !VAZIAS.test(w)))
/** Tarefa da lista muito parecida com o que está sendo digitado (metade ou mais das palavras em comum). */
export function parecida(texto: string, itens: Item[]): Item | null {
  const a = palavras(texto); if (a.size < 2) return null
  let melhor: Item | null = null, nota = 0.49
  for (const i of itens) {
    const b = palavras(i.texto), comuns = [...a].filter((p) => b.has(p)).length, j = comuns / (a.size + b.size - comuns)
    if (j > nota) { nota = j; melhor = i }
  }
  return melhor
}

export const quando = (d: string, hoje: string) => (d === hoje ? 'hoje' : d === addDays(hoje, 1) ? 'amanhã' : d === addDays(hoje, -1) ? 'ontem' : d.slice(8, 10) + '/' + d.slice(5, 7) + (d.slice(0, 4) === hoje.slice(0, 4) ? '' : '/' + d.slice(0, 4)))
const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']   // 1 = segunda … 7 = domingo
export const DIAS_SEMANA = DIAS
export const diasTexto = (d: number[]) => { const o = [...d].sort((a, b) => a - b); return o.length === 7 ? 'todos os dias' : o.join() === '1,2,3,4,5' ? 'todo dia útil' : o.map((x) => DIAS[x - 1]).join(', ') }
