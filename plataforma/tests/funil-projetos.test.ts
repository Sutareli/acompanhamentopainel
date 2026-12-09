import { test } from 'node:test'
import assert from 'node:assert/strict'
import { datasAoMover, ETAPA_INFO, etapaIdx, pctEtapa, unidadesDaEtapa } from '../src/lib/funilProjetos'

test('funil tem 8 etapas, com Análise de esforço entre Especificação e Chamado aberto', () => {
  assert.deepEqual(ETAPA_INFO.map((e) => e.label), ['Ideia', 'Priorização', 'Especificação', 'Análise de esforço', 'Chamado aberto', 'Desenvolvimento', 'Homologação', 'Produção'])
})
test('andamento acompanha a etapa', () => {
  assert.equal(pctEtapa('ideia'), 0); assert.equal(pctEtapa('producao'), 100); assert.equal(pctEtapa(null), 0)
  assert.equal(etapaIdx('analise_esforco'), 3)
})
test('avançar guarda a data; voltar apaga as etapas seguintes', () => {
  const d = { ideia: '2026-12-01', priorizacao: '2026-12-02', especificacao: '2026-12-03' }
  assert.deepEqual(datasAoMover(d, 'analise_esforco', '2026-12-07'), { ...d, analise_esforco: '2026-12-07' })
  assert.deepEqual(datasAoMover(d, 'priorizacao', '2026-12-05'), { ideia: '2026-12-01', priorizacao: '2026-12-05' })
})
test('status das unidades segue a etapa', () => {
  assert.deepEqual(unidadesDaEtapa('chamado_aberto'), { a_iniciar: 1, em_andamento: 0, concluido: 0 })
  assert.deepEqual(unidadesDaEtapa('homologacao'), { a_iniciar: 0, em_andamento: 1, concluido: 0 })
  assert.deepEqual(unidadesDaEtapa('producao'), { a_iniciar: 0, em_andamento: 0, concluido: 1 })
})

import { datasAte, validarDatasEtapas } from '../src/lib/funilProjetos'
test('cadastro: datas das etapas', () => {
  const H = '2026-12-07'
  assert.equal(validarDatasEtapas('especificacao', { ideia: '2026-12-01', especificacao: '2026-12-03' }, H), null)
  assert.match(validarDatasEtapas('especificacao', { ideia: '2026-12-01' }, H)!, /Informe a data/)
  assert.match(validarDatasEtapas('priorizacao', { ideia: '2026-12-05', priorizacao: '2026-12-02' }, H)!, /anterior/)
  assert.match(validarDatasEtapas('ideia', { ideia: '2026-12-09' }, H)!, /futura/)
  assert.deepEqual(datasAte('priorizacao', { ideia: 'a', priorizacao: 'b', producao: 'c' }), { ideia: 'a', priorizacao: 'b' })
})

import { escopoDe, ESCOPO_INFO } from '../src/lib/funilProjetos'
test('frente do projeto: sem definição conta como do time', () => {
  assert.equal(escopoDe(null), 'time'); assert.equal(escopoDe('rocco'), 'rocco'); assert.equal(escopoDe('x'), 'time')
  assert.equal(ESCOPO_INFO.rocco.titulo, 'Projetos Rocco'); assert.equal(ESCOPO_INFO.time.titulo, 'Projetos do time')
})
