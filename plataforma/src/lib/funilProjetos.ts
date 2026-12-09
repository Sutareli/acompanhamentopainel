/** Funil dos Projetos (regras puras, sem rede). */

export const ETAPAS = ['ideia', 'priorizacao', 'especificacao', 'analise_esforco', 'chamado_aberto', 'desenvolvimento', 'homologacao', 'producao'] as const
export type Etapa = (typeof ETAPAS)[number]

export interface EtapaInfo { k: Etapa; label: string; curto: string; cor: string; ajuda: string }
export const ETAPA_INFO: EtapaInfo[] = [
  { k: 'ideia', label: 'Ideia', curto: 'Ideia', cor: '#8c92a8', ajuda: 'Projeto pensado e registrado, aguardando priorização.' },
  { k: 'priorizacao', label: 'Priorização', curto: 'Priorização', cor: '#7a80a6', ajuda: 'Debatido e priorizado: criticidade e ordem definidas.' },
  { k: 'especificacao', label: 'Especificação', curto: 'Especif.', cor: '#666ca4', ajuda: 'Escopo, regras e entregáveis sendo especificados.' },
  { k: 'analise_esforco', label: 'Análise de esforço', curto: 'Esforço', cor: '#5559a6', ajuda: 'Estimativa de esforço, prazo e recursos necessários.' },
  { k: 'chamado_aberto', label: 'Chamado aberto', curto: 'Chamado', cor: '#4848a6', ajuda: 'Chamado aberto, aguardando o início do desenvolvimento.' },
  { k: 'desenvolvimento', label: 'Desenvolvimento', curto: 'Desenv.', cor: '#3b399c', ajuda: 'Em desenvolvimento: acompanhar prazo e andamento.' },
  { k: 'homologacao', label: 'Homologação', curto: 'Homolog.', cor: '#2f2c8c', ajuda: 'Entregue para validação antes de ir para produção.' },
  { k: 'producao', label: 'Produção', curto: 'Produção', cor: '#2f7a4d', ajuda: 'Projeto em produção (concluído).' },
]

export const etapaIdx = (k?: string | null) => Math.max(0, ETAPAS.indexOf((k || 'ideia') as Etapa))
export const etapaInfo = (k?: string | null) => ETAPA_INFO[etapaIdx(k)]
/** Andamento = posição no funil: Ideia 0% … Produção 100%. */
export const pctEtapa = (k?: string | null) => Math.round((etapaIdx(k) * 100) / (ETAPAS.length - 1))

/** Status das unidades que acompanha a etapa (só para projetos de 1 unidade e não cancelados). */
export function unidadesDaEtapa(k: Etapa): { a_iniciar: number; em_andamento: number; concluido: number } {
  if (k === 'producao') return { a_iniciar: 0, em_andamento: 0, concluido: 1 }
  if (k === 'desenvolvimento' || k === 'homologacao') return { a_iniciar: 0, em_andamento: 1, concluido: 0 }
  return { a_iniciar: 1, em_andamento: 0, concluido: 0 }
}

/** Datas de etapa ao mover o projeto: guarda a data da nova etapa; ao voltar, apaga as etapas posteriores. */
export function datasAoMover(datas: Record<string, string> | null | undefined, para: Etapa, data: string): Record<string, string> {
  const i = etapaIdx(para)
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(datas || {})) if (ETAPAS.includes(k as Etapa) && etapaIdx(k) < i) out[k] = v
  out[para] = data
  return out
}

/** Mantém só as datas das etapas até a atual (as posteriores não fazem sentido). */
export function datasAte(fase: Etapa, datas: Record<string, string | undefined>): Record<string, string> {
  const i = etapaIdx(fase); const out: Record<string, string> = {}
  ETAPAS.forEach((k, j) => { const v = datas[k]; if (j <= i && v) out[k] = v })
  return out
}

/** Valida as datas do cadastro: a da etapa atual é obrigatória, nenhuma no futuro e todas em ordem. */
export function validarDatasEtapas(fase: Etapa, datas: Record<string, string | undefined>, hoje: string): string | null {
  const i = etapaIdx(fase)
  if (!datas[fase]) return `Informe a data em que o projeto entrou em ${etapaInfo(fase).label}.`
  let ultima = ''; let ultimaNome = ''
  for (let j = 0; j <= i; j++) {
    const k = ETAPAS[j]; const v = datas[k]
    if (!v) continue
    if (v > hoje) return `A data de ${etapaInfo(k).label} não pode ser futura.`
    if (ultima && v < ultima) return `A data de ${etapaInfo(k).label} não pode ser anterior à de ${ultimaNome}.`
    ultima = v; ultimaNome = etapaInfo(k).label
  }
  return null
}

/** Frentes de projeto: mesmo funil, públicos diferentes. */
export type Escopo = 'time' | 'rocco'
export const ESCOPO_INFO: Record<Escopo, { titulo: string; curto: string; ajuda: string; publico: string }> = {
  time: { titulo: 'Projetos do time', curto: 'Do time', ajuda: 'Projetos individuais de cada analista: workshops, implantação de operação, iniciativas próprias.', publico: 'para apresentar ao time' },
  rocco: { titulo: 'Projetos Rocco', curto: 'Rocco (plataforma)', ajuda: 'Evolução da plataforma Rocco: novos módulos, reformulações, visões de dados.', publico: 'para apresentar à Almawave' },
}
export const escopoDe = (e?: string | null): Escopo => (e === 'rocco' ? 'rocco' : 'time')
