import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clienteDe, fmtMeta, gerarXlsx, linhasDaPlanilha, LinhaMeta, metaVazia, parseMeta, resumir } from '../src/lib/cadmetas'
import { lerXlsxComFormato } from '../src/lib/xlsx'

const L = (p: Partial<LinhaMeta>): LinhaMeta => ({ linha: 1, campanha: 'C1', kpi: 'TMA', meta_num: null, meta_txt: null, meta_fmt: null, mes: null, periodo: null, produto: 'AGIBANK', tipo: 'CX', ...p })

test('formata a meta como o Excel mostra', () => {
  assert.equal(fmtMeta(L({ meta_num: 0.05, meta_fmt: '0%' })), '5%')
  assert.equal(fmtMeta(L({ meta_num: 0.045, meta_fmt: '0.00%' })), '4,50%')
  assert.equal(fmtMeta(L({ meta_num: 0.002, meta_fmt: '0.0%' })), '0,2%')
  assert.equal(fmtMeta(L({ meta_num: 20 / 1440, meta_fmt: 'h:mm' })), '00:20')
  assert.equal(fmtMeta(L({ meta_num: 0.2125, meta_fmt: 'h:mm:ss' })), '05:06:00')
  assert.equal(fmtMeta(L({ meta_num: 0.2638888888888889, meta_fmt: '[h]:mm:ss;@' })), '06:20:00')
  assert.equal(fmtMeta(L({ meta_num: 381.47, meta_fmt: '0.00' })), '381,47')
  assert.equal(fmtMeta(L({ meta_num: 425.00000000000034, meta_fmt: 'General' })), '425')
  assert.equal(fmtMeta(L({ meta_txt: '3,00%', meta_fmt: 'General' })), '3,00%')
})
test('meta vazia: vazio ou traço', () => {
  assert.equal(metaVazia(L({})), true); assert.equal(metaVazia(L({ meta_txt: '—' })), true)
  assert.equal(metaVazia(L({ meta_num: 0, meta_fmt: '0%' })), false); assert.equal(metaVazia(L({ meta_txt: '70% da operação' })), false)
})
test('interpreta o que foi digitado', () => {
  assert.deepEqual(parseMeta('85%'), { num: 0.85, txt: null, fmt: '0%' })
  assert.deepEqual(parseMeta('3,5%'), { num: 0.035, txt: null, fmt: '0.0%' })
  assert.deepEqual(parseMeta('00:04:30'), { num: 270 / 86400, txt: null, fmt: 'h:mm:ss' })
  assert.deepEqual(parseMeta('650'), { num: 650, txt: null, fmt: 'General' })
  assert.deepEqual(parseMeta('85', '0%'), { num: 0.85, txt: null, fmt: '0%' })
  assert.equal(parseMeta('', '0%').num, null)
  assert.deepEqual(parseMeta('70% da operação'), { num: null, txt: '70% da operação', fmt: 'General' })
})
test('resumo: KPI conta uma vez por cliente e vale se pelo menos uma campanha tiver meta', () => {
  const r = resumir([
    L({ campanha: 'A', kpi: 'TMA', meta_num: 0.1, meta_fmt: 'h:mm' }), L({ campanha: 'B', kpi: 'TMA', meta_num: 0.1, meta_fmt: 'h:mm' }),
    L({ campanha: 'A', kpi: 'ABS', meta_num: 0.03, meta_fmt: '0%' }), L({ campanha: 'B', kpi: 'ABS', meta_txt: '—' }),
    L({ campanha: 'X', kpi: 'NS', produto: 'Nubank ag', tipo: 'DC', meta_num: 0.8, meta_fmt: '0%' }),
    L({ campanha: 'Y', kpi: null, produto: 'Nubank ag', tipo: 'DC' }),
  ])
  assert.deepEqual(r.clientes.map((c) => [c.pilar, c.cliente, c.indicadores, c.informadas]), [['CX', 'Agibank', 2, 2], ['DC', 'Nubank AG', 1, 1]])
  assert.deepEqual([r.total.indicadores, r.total.informadas], [3, 3])
  const nenhuma = resumir([L({ campanha: 'A', kpi: 'HE' }), L({ campanha: 'B', kpi: 'HE', meta_txt: '—' })])
  assert.deepEqual([nenhuma.total.indicadores, nenhuma.total.informadas], [1, 0])
  assert.equal(clienteDe('NEO'), 'Neoenergia'); assert.equal(clienteDe('NOVO CLIENTE'), 'Novo Cliente')
})
test('download (.xlsx) relido traz os mesmos valores e formatos', async () => {
  const linhas = [L({ meta_num: 0.045, meta_fmt: '0.00%' }), L({ linha: 2, kpi: 'TMA', meta_num: 0.2125, meta_fmt: 'h:mm:ss' }), L({ linha: 3, kpi: 'Q', meta_txt: '70% da operação', mes: '2026-11-01' })]
  const blob = gerarXlsx(linhas, resumir(linhas))
  const abas = await lerXlsxComFormato(await blob.arrayBuffer())
  assert.deepEqual(abas.map((a) => a.nome), ['base', 'Tabela'])
  const { linhas: volta } = linhasDaPlanilha(abas)
  assert.deepEqual(volta.map((l) => [l.meta_num, l.meta_txt, l.meta_fmt, l.mes]), [[0.045, null, '0.00%', null], [0.2125, null, 'h:mm:ss', null], [null, '70% da operação', 'General', '2026-11-01']])
})

import { ehIsento } from '../src/lib/cadmetas'
test('indicador sem meta nativa conta como informado (todos os clientes ou só um)', () => {
  const linhas = [L({ kpi: 'Atendidas' }), L({ kpi: 'Atendidas', produto: 'SKY' }), L({ kpi: 'TMA', produto: 'SKY' })]
  assert.deepEqual(resumir(linhas).clientes.map((c) => c.informadas), [0, 0])
  const todos = resumir(linhas, [{ kpi: ' atendidas ', produto: null }])
  assert.deepEqual(todos.clientes.map((c) => [c.cliente, c.indicadores, c.informadas]), [['Agibank', 1, 1], ['Sky', 2, 1]])
  const soSky = resumir(linhas, [{ kpi: 'Atendidas', produto: 'sky' }])
  assert.deepEqual(soSky.clientes.map((c) => [c.cliente, c.informadas]), [['Agibank', 0], ['Sky', 1]])
  assert.equal(ehIsento(L({ kpi: 'TMA' }), [{ kpi: 'Atendidas', produto: null }]), false)
})

test('Tipo vazio: pilar vem das outras linhas do mesmo produto (sem diferenciar maiúsculas)', () => {
  const r = resumir([L({ produto: 'ENEL', tipo: 'CX', kpi: 'TMA', meta_num: 0.1, meta_fmt: 'h:mm' }), L({ produto: 'Enel', tipo: null, kpi: 'NS', meta_num: 0.8, meta_fmt: '0%' }), L({ produto: 'Novo', tipo: null, kpi: 'X' })])
  assert.deepEqual(r.clientes.map((c) => [c.pilar, c.cliente, c.indicadores, c.informadas]), [['CX', 'Enel', 2, 2], ['—', 'Novo', 1, 0]])
})
