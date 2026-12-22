import test from 'node:test'
import assert from 'node:assert/strict'
import type { CsatRes, Resumo } from '../src/pages/Cockpit'
import { recortarPessoa } from '../src/lib/cockpitPessoa'

const resumo = [{ id: 'a', nome: 'Pessoa A' }, { id: 'b', nome: 'Pessoa B' }] as Resumo[]
const csat: CsatRes = {
  geral: { n: 35, prom: 25 },
  clientes: [{ cliente: 'X', analista_id: 'a', n: 10, prom: 9 }, { cliente: 'Y', analista_id: 'b', n: 20, prom: 12 }, { cliente: 'Z', analista_id: null, n: 5, prom: 4 }],
  carteira_sem_resposta: [{ cliente: 'W', analista_id: 'a' }, { cliente: 'V', analista_id: 'b' }],
}

test('com uma pessoa escolhida, nada de outra pessoa (nem cliente sem responsável) sobra', () => {
  const r = recortarPessoa(resumo, csat, 'a')
  assert.deepEqual(r.resumo.map((x) => x.id), ['a'])
  assert.deepEqual(r.csat, { geral: { n: 10, prom: 9 }, clientes: [csat.clientes[0]], carteira_sem_resposta: [csat.carteira_sem_resposta[0]] })
})
test('sem escolha mostra a equipe toda; pessoa fora da lista não cai na equipe', () => {
  assert.equal(recortarPessoa(resumo, csat, '').resumo.length, 2)
  const r = recortarPessoa(resumo, csat, 'zzz')
  assert.equal(r.resumo.length, 0); assert.equal(r.csat!.clientes.length, 0); assert.equal(r.csat!.geral.n, 0)
})
test('C-SAT ainda não carregado continua nulo', () => assert.equal(recortarPessoa(resumo, null, 'a').csat, null))
