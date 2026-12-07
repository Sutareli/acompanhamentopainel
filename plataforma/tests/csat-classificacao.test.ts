import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classificarCsat, completarClassificacao } from '../src/csat/classificacao'

test('nota → C-SAT, Detrator, Promotor, Neutro (formato da planilha)', () => {
  assert.deepEqual(classificarCsat(1), { 'C-SAT': 'D', Detrator: 1, Promotor: 0, Neutro: 0 })
  assert.deepEqual(classificarCsat('2'), { 'C-SAT': 'D', Detrator: 1, Promotor: 0, Neutro: 0 })
  assert.deepEqual(classificarCsat(3), { 'C-SAT': 'N', Detrator: 0, Promotor: 0, Neutro: 1 })
  assert.deepEqual(classificarCsat('4'), { 'C-SAT': 'P', Detrator: 0, Promotor: 1, Neutro: 0 })
  assert.deepEqual(classificarCsat(5), { 'C-SAT': 'P', Detrator: 0, Promotor: 1, Neutro: 0 })
  assert.equal(classificarCsat(''), null); assert.equal(classificarCsat('x'), null); assert.equal(classificarCsat(6), null); assert.equal(classificarCsat(null), null)
})
test('preenche só o que falta e mantém o que já veio', () => {
  assert.deepEqual(completarClassificacao({ 'Avaliação CSAT': 4 }), { 'Avaliação CSAT': 4, 'C-SAT': 'P', Detrator: 0, Promotor: 1, Neutro: 0 })
  const cheia = { 'Avaliação CSAT': 3, 'C-SAT': 'n', Detrator: 0, Promotor: 0, Neutro: 1 }
  assert.equal(completarClassificacao(cheia), cheia)
  assert.deepEqual(completarClassificacao({ Código: 'a' }), { Código: 'a' })
})
