import test from 'node:test'
import assert from 'node:assert/strict'
import { calcular, faltas, lerRegra, limitesDoMes, mesAnterior, meses, nivel, ordenarPor, Pessoa, pontos, proximosPassos, REGRA } from '../src/ranking/regra'

type P4 = [number, number][]
const pessoa = (nome: string, [c, e, h, j]: P4, temCarteira = true): Pessoa => ({ id: nome, nome, temCarteira, m: { csat: { n: c[0], ok: c[1] }, entregas: { n: e[0], ok: e[1] }, chamados: { n: h[0], ok: h[1] }, jornada: { n: j[0], ok: j[1] } } })
const cheio: P4 = [[100, 100], [20, 20], [10, 10], [20, 20]]

test('pontos: piso é metade da meta, meta vale 100', () => {
  assert.equal(pontos(85, 85), 100); assert.equal(pontos(42.5, 85), 0); assert.equal(pontos(63.75, 85), 50); assert.equal(pontos(10, 85), 0); assert.equal(pontos(0, 0), 100)
})
test('nota pondera os pilares e não depende dos colegas', () => {
  const a = pessoa('A', [[100, 85], [20, 19], [10, 9], [20, 19]]), b = pessoa('B', [[100, 0], [20, 20], [10, 10], [20, 20]])
  const so = calcular([a], REGRA)[0].nota!, junto = calcular([b, a], REGRA)
  assert.ok(Math.abs(so - 100) < 1e-9); assert.equal(junto[0].nome, 'A'); assert.equal(junto[0].nota, so); assert.ok(Math.abs(junto[1].nota! - 50) < 1e-9)
})
test('sem amostra: peso redistribuído até a cobertura mínima; abaixo dela fica sem nota e sem posição', () => {
  const [semEnt] = calcular([pessoa('A', [[100, 100], [4, 0], [10, 10], [20, 20]])], REGRA)   // 80% dos pesos
  assert.ok(Math.abs(semEnt.nota! - 100) < 1e-9); assert.equal(semEnt.p.entregas.pts, null)
  const [semCsat] = calcular([pessoa('A', [[9, 9], [20, 20], [10, 10], [20, 20]])], REGRA)
  assert.equal(semCsat.nota, null); assert.equal(semCsat.pos, null); assert.deepEqual(faltas(semCsat, REGRA, null), ['Falta 1 avaliação para medir cliente.'])
  const [semCart] = calcular([pessoa('A', [[0, 0], [20, 20], [0, 0], [20, 20]], false)], REGRA)
  assert.deepEqual(faltas(semCart, REGRA, null), ['Sem clientes na carteira.'])
})
test('ordem por pilar usa o resultado bruto e tira quem não tem amostra', () => {
  const l = calcular([pessoa('A', cheio), pessoa('B', [[100, 90], [2, 2], [10, 10], [20, 20]])], REGRA)
  assert.deepEqual(ordenarPor(l, 'csat').map((x) => x.nome), ['A', 'B']); assert.deepEqual(ordenarPor(l, 'entregas').map((x) => x.nome), ['A'])
})
test('próximos passos: vencidas e maior perda; nada quando tudo está na meta', () => {
  const l = calcular([pessoa('A', [[35, 25], [27, 23], [11, 9], [16, 14]]), pessoa('B', cheio)], REGRA)
  const p = proximosPassos(l.find((x) => x.nome === 'A')!, l, REGRA)
  assert.deepEqual(p.map((x) => x.texto), ['Concluir 3 tarefas vencidas', 'Receber nota 4 ou 5 nas próximas 10 avaliações']); assert.ok(p.every((x) => x.ganho > 0))
  assert.deepEqual(proximosPassos(l.find((x) => x.nome === 'B')!, l, REGRA), [])
})
test('regra do banco: vazia, incompleta ou fora de faixa não quebra; todos os pesos zerados não gera nota', () => {
  assert.deepEqual(lerRegra(null), REGRA); assert.equal(lerRegra({ meta: { csat: 300 } }).meta.csat, 100); assert.equal(lerRegra({ peso: { csat: 'x' } }).peso.csat, 50)
  assert.equal(calcular([pessoa('A', cheio)], { ...REGRA, peso: { csat: 0, entregas: 0, chamados: 0, jornada: 0 } })[0].nota, null)
})
test('níveis pela nota arredondada', () => { assert.equal(nivel(89.6).nome, 'Referência'); assert.equal(nivel(74.4).nome, 'No ritmo'); assert.equal(nivel(0).nome, 'Em construção') })
test('meses: começa em nov/2026, atravessa o ano e o mês atual vai até hoje', () => {
  assert.deepEqual(meses('2027-01-10'), ['2026-11', '2026-12', '2027-01']); assert.equal(meses('2027-12-01').length, 6)
  assert.deepEqual(limitesDoMes('2026-12', '2026-12-22'), ['2026-12-01', '2026-12-22']); assert.deepEqual(limitesDoMes('2026-11', '2026-12-22'), ['2026-11-01', '2026-11-30'])
  assert.equal(mesAnterior('2026-11'), null); assert.equal(mesAnterior('2027-01'), '2026-12')
})
