import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcular, candidataSustentacao, LinhaSaude, mesAnterior, notaChamados, notaCsat, notaQualidade, sinalDeVolta } from '../src/lib/saude'

const base = (over: Partial<LinhaSaude> = {}): LinhaSaude => ({
  cliente: 'X', analista_id: null, analista_nome: null, registro: null,
  csat_perf_n: 0, csat_perf_prom: 0, csat_exec_n: 0, csat_exec_prom: 0,
  ch_total: 0, ch_com_prazo: 0, ch_no_prazo: 0, ch_reincidentes: 0, ...over,
})
const reg = (over = {}) => ({ cliente: 'X', mes: '2026-12-01', assertividade: 96, aderencia: 90, embaixador_participou: true, foi_aos_labs: true, fase: null, observacao: null, ...over })

test('qualidade: 95% = 100, 85% = 0, linear entre', () => {
  assert.equal(notaQualidade(95), 100); assert.equal(notaQualidade(99), 100)
  assert.equal(notaQualidade(90), 50); assert.equal(notaQualidade(85), 0); assert.equal(notaQualidade(70), 0)
  assert.equal(notaQualidade(null), null)
})

test('C-SAT: visão com menos de 20 respostas fica de fora', () => {
  assert.equal(notaCsat({ csat_perf_n: 100, csat_perf_prom: 82, csat_exec_n: 5, csat_exec_prom: 1 }), 82)
  assert.equal(notaCsat({ csat_perf_n: 100, csat_perf_prom: 82, csat_exec_n: 20, csat_exec_prom: 15 }), (82 + 75) / 2)
  assert.equal(notaCsat({ csat_perf_n: 6, csat_perf_prom: 2, csat_exec_n: 0, csat_exec_prom: 0 }), null)
})

test('chamados: % no prazo menos 5 por reincidente; sem chamados = 100', () => {
  assert.equal(notaChamados({ ch_total: 0, ch_com_prazo: 0, ch_no_prazo: 0, ch_reincidentes: 0 }), 100)
  assert.equal(notaChamados({ ch_total: 10, ch_com_prazo: 10, ch_no_prazo: 8, ch_reincidentes: 1 }), 75)
  assert.equal(notaChamados({ ch_total: 2, ch_com_prazo: 0, ch_no_prazo: 0, ch_reincidentes: 0 }), null)
})

test('exemplo do documento: 91, verde', () => {
  const r = calcular(base({ registro: reg(), csat_perf_n: 100, csat_perf_prom: 82, csat_exec_n: 100, csat_exec_prom: 74, ch_total: 25, ch_com_prazo: 25, ch_no_prazo: 22, ch_reincidentes: 1 }))
  assert.equal(r.indice, 91); assert.equal(r.farol, 'verde'); assert.equal(r.completo, true)
})

test('sem assertividade não há índice', () => {
  assert.equal(calcular(base({ registro: reg({ assertividade: null }) })).farol, 'sem_dados')
  assert.equal(calcular(base()).indice, null)
})

test('trava: componente abaixo de 50 limita ao amarelo', () => {
  const r = calcular(base({ registro: reg({ embaixador_participou: false, foi_aos_labs: false }) }))
  assert.ok(r.indice! >= 85); assert.equal(r.farol, 'amarelo'); assert.equal(r.travas.length, 1)
})

test('trava: assertividade em 85% ou menos é vermelho direto', () => {
  assert.equal(calcular(base({ registro: reg({ assertividade: 84 }) })).farol, 'vermelho')
})

test('pesos se redistribuem quando falta componente', () => {
  const r = calcular(base({ registro: reg({ aderencia: null, embaixador_participou: null, foi_aos_labs: null }) }))
  assert.equal(r.completo, false); assert.equal(r.indice, 100)
})

test('candidata à sustentação e sinal de volta', () => {
  const v = { r: calcular(base({ registro: reg() })), assertividade: 96 }
  const a = { r: { ...v.r, farol: 'amarelo' as const }, assertividade: 93 }
  assert.equal(candidataSustentacao([v, v, v]), true)
  assert.equal(candidataSustentacao([v, v]), false)
  assert.equal(sinalDeVolta([a, a]), 'Amarelo em 2 meses seguidos')
  assert.equal(sinalDeVolta([v, a]), null)
})

test('mês anterior atravessa o ano', () => {
  assert.equal(mesAnterior('2026-01-01'), '2025-12-01')
  assert.equal(mesAnterior('2026-12-01', 2), '2026-10-01')
})
