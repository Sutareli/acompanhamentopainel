import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ETAPAS_1A1, csatDaCarteira, datasPadrao, etapaDoDia, posicaoHoje, somarMeses, statusEtapa, sugerirResultado, validarDatas } from '../src/lib/jornada1a1'

test('4 etapas na ordem da metodologia', () => {
  assert.deepEqual(ETAPAS_1A1.map((e) => e.nome), ['Planejar', 'Executar', 'Checar', 'Ajustar'])
})
test('datas padrão seguem as semanas do mês (fevereiro e dezembro)', () => {
  const d = datasPadrao('2026-12-01')
  assert.deepEqual(d[1], { ini: '2026-12-01', fim: '2026-12-07' }); assert.deepEqual(d[4], { ini: '2026-12-22', fim: '2026-12-31' })
  assert.equal(datasPadrao('2027-02-01')[4].fim, '2027-02-28')
  assert.equal(somarMeses('2026-12-01', 1), '2027-01-01'); assert.equal(somarMeses('2026-01-01', -1), '2025-12-01')
})
test('etapa do dia e posição do hoje na linha', () => {
  assert.equal(etapaDoDia('2026-12-01', null, '2026-12-11'), 2)
  assert.equal(etapaDoDia('2026-12-01', null, '2026-12-31'), 4)
  assert.equal(etapaDoDia('2026-12-01', { 1: { ini: '2026-12-03', fim: '2026-12-05' } }, '2026-12-02'), 0)
  const p = posicaoHoje('2026-12-01', null, '2026-12-11')
  assert.ok(p > 0.25 && p < 0.5)
  assert.equal(posicaoHoje('2026-12-01', null, '2027-01-02'), 1)
})
test('validação das datas', () => {
  const d = datasPadrao('2026-12-01')
  assert.equal(validarDatas(d), null)
  assert.match(validarDatas({ ...d, 2: { ini: '2026-12-06', fim: '2026-12-14' } })!, /depois do fim da etapa 1/)
  assert.match(validarDatas({ ...d, 3: { ini: '2026-12-20', fim: '2026-12-16' } })!, /início está depois do fim/)
})
test('status da etapa', () => {
  assert.equal(statusEtapa(1, [1], 2), 'concluida'); assert.equal(statusEtapa(1, [], 2), 'atrasada')
  assert.equal(statusEtapa(2, [], 2), 'atual'); assert.equal(statusEtapa(4, [], 2), 'proxima')
})
test('C-SAT da carteira e sugestão de resultado', () => {
  const c = csatDaCarteira([{ cliente: 'A', analista_id: 'x', n: 100, prom: 90 }, { cliente: 'B', analista_id: 'x', n: 100, prom: 70 }, { cliente: 'C', analista_id: 'y', n: 50, prom: 10 }], 'x')
  assert.equal(c.n, 200); assert.equal(c.pct, 80); assert.equal(c.clientes[0].cliente, 'B')
  assert.equal(sugerirResultado(80, 82), 'melhorou'); assert.equal(sugerirResultado(80, 80.5), 'manteve'); assert.equal(sugerirResultado(80, 77), 'piorou'); assert.equal(sugerirResultado(null, 80), null)
})

import { csatOperacoes, daOperacao, mesesEntre, periodoExtenso, sugerirOperacao } from '../src/lib/jornada1a1'
test('apresentação: sugestão de operação, meses, C-SAT por operação', () => {
  const cart = ['Claro', 'Claro Móvel', 'SKY SAC', 'Sky']
  assert.equal(sugerirOperacao('Visitei a claro movel ontem', cart), 'Claro Móvel')
  assert.equal(sugerirOperacao('Reunião com a Sky sobre fila', cart), 'Sky')
  assert.equal(sugerirOperacao('Esclarecer a fila', cart), null)
  assert.deepEqual(mesesEntre('2026-11-15', '2027-01-03'), ['2026-11-01', '2026-12-01', '2027-01-01'])
  const c = csatOperacoes([{ cliente: 'CLARO MÓVEL', analista_id: 'x', n: 100, prom: 80 }, { cliente: 'Sky', analista_id: 'x', n: 50, prom: 10 }], ['Claro Movel'])
  assert.equal(c.pct, 80)
  assert.ok(daOperacao('claro móvel', ['Claro Móvel'])); assert.ok(!daOperacao(null, ['Claro']))
  assert.equal(periodoExtenso('2026-10-01', '2026-12-01'), 'outubro a dezembro 2026')
})
