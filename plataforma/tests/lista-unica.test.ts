import test from 'node:test'
import assert from 'node:assert/strict'
import type { Micro } from '../src/lib/rules'
import { statusGeral } from '../src/lib/rules'
import { atrasado, comFeitas, comQuantidade, concluir, diasTexto, montarItens, naAba, ordenar, paraStatus, parecida, quando, resumoDia, TarefaDia, Unidades } from '../src/lib/listaUnica'

const H = '2026-12-22'
let n = 0
const u = (q: number, a: number, e: number, c: number, x: number): Unidades => ({ quantidade: q, a_iniciar: a, em_andamento: e, concluido: c, cancelado: x })
const micro = (demanda: string, data_target: string, un: Unidades = u(1, 1, 0, 0, 0), o: Partial<Micro> = {}): Micro => ({
  id: 'm' + ++n, criticidade: 'media', responsavel_id: 'a', responsavel_nome: 'A', criado_por: 'a', demanda, resumo: null, data_target, ...un, observacoes: null, criado_em: '', atualizado_em: '', mes_referencia: null,
  status_geral: statusGeral(un.a_iniciar, un.em_andamento, un.concluido, un.cancelado, un.quantidade), atrasada: false, pct_conclusao: 0, tipo_projeto: 'micro', com_quem_id: null, com_quem_nome: null, ...o })
const tarefa = (descricao: string, o: Partial<TarefaDia> = {}): TarefaDia => ({ id: 't' + ++n, block_id: 'b', descricao, ordem: 0, concluida: false, concluida_em: null, fixa_id: null, pontual: false, recorrente_id: null, micro_id: null, ...o })
const feita = u(1, 0, 0, 1, 0)

test('tarefa ligada à entrega aparece uma vez só; projetos ficam de fora', () => {
  const m = micro('Ata', H), p = micro('Projeto', H, undefined, { tipo_projeto: 'macro' })
  assert.deepEqual(montarItens([m, p], [tarefa('Ata', { micro_id: m.id }), tarefa('E-mails')], H).map((i) => i.texto), ['Ata', 'E-mails'])
})
test('abas: atrasada e de hoje em Hoje, futura em Próximos, feita ontem só em Concluídas', () => {
  const [at, hj, fu, on] = montarItens([micro('a', '2026-12-20'), micro('b', H), micro('c', '2026-12-23'), micro('d', '2026-12-20', feita, { concluido_em: '2026-12-21T15:00:00Z' })], [], H)
  assert.ok(naAba(at, 'hoje', H) && atrasado(at, H) && naAba(hj, 'hoje', H) && !atrasado(hj, H))
  assert.ok(naAba(fu, 'prox', H) && !naAba(fu, 'hoje', H)); assert.ok(naAba(on, 'ok', H) && !naAba(on, 'hoje', H))
})
test('dia de encerramento usa o fuso da plataforma (23h30 em Fortaleza ainda é o mesmo dia)', () => {
  const [i] = montarItens([micro('x', H, feita, { concluido_em: '2026-12-23T02:30:00Z' })], [], H); assert.equal(i.fim, H)
})
test('ordem: atrasada, prazo, prioridade, e as feitas no fim', () => {
  const l = montarItens([micro('feita', H, feita, { concluido_em: H + 'T12:00:00Z' }), micro('média', H), micro('alta', H, undefined, { criticidade: 'alta' }), micro('atrasada', '2026-12-19')], [], H).sort(ordenar(H))
  assert.deepEqual(l.map((i) => i.texto), ['atrasada', 'alta', 'média', 'feita'])
})
test('resumo do dia: cancelada não pesa, rotina conta no dia e não no mês', () => {
  const r = resumoDia(montarItens([micro('a', H, feita, { concluido_em: H + 'T12:00:00Z' }), micro('b', H), micro('c', H, u(1, 0, 0, 0, 1), { concluido_em: H + 'T12:00:00Z' }),
    micro('r', H, feita, { rotina: true, concluido_em: H + 'T12:00:00Z' }), micro('nov', '2026-11-30', feita)], [tarefa('fixa', { concluida: true })], H), H)
  assert.deepEqual([r.total, r.feitas, r.pct, r.entregasMes], [4, 3, 75, 1])
})
test('unidades: toda mudança mantém a soma igual à quantidade', () => {
  const casos = [u(1, 1, 0, 0, 0), u(5, 2, 0, 3, 0), u(5, 0, 1, 2, 2), u(3, 0, 0, 0, 3), u(4, 0, 0, 4, 0)]
  const ok = (x: Unidades | null) => !x || x.a_iniciar + x.em_andamento + x.concluido + x.cancelado === x.quantidade && Object.values(x).every((v) => v >= 0)
  for (const c of casos) {
    for (const s of ['a_iniciar', 'em_andamento', 'concluido', 'concluido_parcial', 'cancelado'] as const) assert.ok(ok(paraStatus(c, s)), s)
    for (const k of [-1, 0, 1, 2, 5, 99]) assert.ok(ok(comFeitas(c, k)) && ok(comQuantidade(c, k)))
    assert.ok(ok(concluir(c)) && concluir(c).concluido > 0)
  }
  assert.equal(paraStatus(u(1, 1, 0, 0, 0), 'concluido_parcial'), null)
  assert.deepEqual(comFeitas(u(5, 5, 0, 0, 0), 2), u(5, 0, 3, 2, 0)); assert.deepEqual(comQuantidade(u(5, 0, 3, 2, 0), 2), u(2, 0, 0, 2, 0))
  assert.deepEqual(concluir(u(5, 1, 0, 2, 2)), u(5, 0, 0, 3, 2))
})
test('aviso de repetida: ignora acento e palavras de ligação; não acusa tarefas diferentes', () => {
  const l = montarItens([micro('Enviar a ata do laboratório', H), micro('Preencher backlog', H)], [], H)
  assert.equal(parecida('ata laboratorio enviar', l)?.texto, 'Enviar a ata do laboratório'); assert.equal(parecida('Reunião com fornecedor', l), null); assert.equal(parecida('ata', l), null)
})
test('textos de data e repetição', () => {
  assert.deepEqual([quando(H, H), quando('2026-12-23', H), quando('2026-12-21', H), quando('2026-12-05', H), quando('2027-01-05', H)], ['hoje', 'amanhã', 'ontem', '05/12', '05/01/2027'])
  assert.equal(diasTexto([5, 1, 2, 4, 3]), 'todo dia útil'); assert.equal(diasTexto([4, 2]), 'ter, qui')
})
