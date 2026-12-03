import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bloqueiaEscrita, definirSomenteLeitura } from '../src/lib/somenteLeitura'

const U = 'https://x.supabase.co'
test('fora do modo Ver como nada é bloqueado', () => {
  definirSomenteLeitura(false)
  assert.equal(bloqueiaEscrita('POST', U + '/rest/v1/daily_tasks'), false)
})
test('no modo Ver como, leituras passam e gravações são bloqueadas', () => {
  definirSomenteLeitura(true)
  assert.equal(bloqueiaEscrita('GET', U + '/rest/v1/daily_tasks?select=*'), false)
  assert.equal(bloqueiaEscrita('HEAD', U + '/rest/v1/daily_tasks'), false)
  for (const m of ['POST', 'PATCH', 'DELETE', 'PUT']) assert.equal(bloqueiaEscrita(m, U + '/rest/v1/daily_tasks'), true)
  assert.equal(bloqueiaEscrita('POST', U + '/rest/v1/rpc/recorrentes_incorporar'), true)
  assert.equal(bloqueiaEscrita('POST', U + '/rest/v1/rpc/cockpit_dias'), false)
  assert.equal(bloqueiaEscrita('POST', U + '/storage/v1/object/anexos/a.pdf'), true)
  assert.equal(bloqueiaEscrita('POST', U + '/functions/v1/definir-senha'), true)
  assert.equal(bloqueiaEscrita('POST', U + '/auth/v1/token?grant_type=refresh_token'), false)
  definirSomenteLeitura(false)
})
