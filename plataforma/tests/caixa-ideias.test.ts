import test from 'node:test'
import assert from 'node:assert/strict'
import { linhasDeIdeia } from '../src/lib/caixaIdeias'

test('Caixa de ideias: cada linha do post-it vira uma ideia', () => {
  assert.deepEqual(linhasDeIdeia('  revisar  SLA \n\n ligar pro cliente\r\n'), ['revisar SLA', 'ligar pro cliente'])
  assert.deepEqual(linhasDeIdeia('   \n '), [])
  assert.equal(linhasDeIdeia('x'.repeat(600))[0].length, 500)
})
