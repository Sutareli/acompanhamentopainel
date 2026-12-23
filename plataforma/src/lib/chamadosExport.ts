import { supabase } from './supabase'
import { Chamado, MESES } from './chamados'
import { fmtDate } from './rules'
import { gerarXlsxChamados } from './xlsxChamados'

/** Cabeçalho e ordem das 70 colunas da planilha original de chamados. */
export const CABECALHO_BASE = ['ID', 'DATA IDENTIFICAÇÃO', 'RESPONSÁVEL ROCCO', 'SOLICITANTE', 'CATEGORIA', 'ITEM - SINTOMA', 'DESCRIÇÃO DO SINTOMA', 'AMBIENTES QUE DEVE APLICADO', 'TIPO', 'SISTEMA OFENSOR', 'VISÃO - IMPACTO', 'SITE', 'CAUSA', 'IMPACTO', 'PRIORIZAÇÃO', 'STATUS', 'FASE', 'RESPONSÁVEL', 'AÇÃO DE TRATATIVA', 'DATA INÍCIO', 'DATA FIM', 'DIAS TRATATIVA', 'PRÓXIMOS PASSOS', 'OBSERVAÇÃO', 'TICKET', 'TRATADO DENTRO DO PRAZO?', 'REINCIDENTE ?', 'CHAMADO ANTERIOR', 'EXPURGO', 'JUSTIFICATIVA', 'Tipo de Item', 'Caminho', 'SITE2', 'DATA_FIM', 'Status_Prazo', 'DIAS_TRATATIVA', 'SLA', 'QTD', 'EM ANDAMENTO', 'SUSPENSO', 'CANCELADO', 'A INICIAR', 'CONCLUÍDOS', 'CONCLUÍDO NO PRAZO', 'CONCLUÍDO FORA PRAZO', 'PENDENTE NO PRAZO', 'PENDENTE FORA PRAZO', 'REINCIDENTES', 'EXP', 'Empresa Responsável', 'Almaviva', 'Almawave', 'Outros', 'PRIORIDADE MÁXIMA', 'MÊS_REF', 'SEMANA_REF', 'DIA_SEMANA', 'ANO_REF', 'Laboratório Rocco', 'Data inicio LabRocco', 'STATUS REAL', 'Coluna12', 'Coluna13', 'Coluna14', 'Coluna15', 'Coluna16', 'CLIENTE', 'Coluna1', 'Coluna2', 'SYSAID']

const d = (v?: string | null) => (v ? fmtDate(v) : '')
/** Valor de cada coluna: o que veio da planilha (texto original) e, na falta, o campo equivalente guardado pela plataforma (chamados cadastrados nela). */
function valor(c: Chamado, h: string): string | null | undefined {
  const p = c.planilha || {}
  if (h === 'CLIENTE' || h === 'AMBIENTES QUE DEVE APLICADO') return c.cliente || p['CLIENTE'] || p['AMBIENTES QUE DEVE APLICADO'] || ''   // H e BO sempre iguais
  if (p[h]) return p[h]
  switch (h) {
    case 'ID': return c.id_chamado
    case 'DATA IDENTIFICAÇÃO': return d(c.data_identificacao)
    case 'RESPONSÁVEL ROCCO': return c.responsavel_rocco
    case 'SOLICITANTE': return c.responsavel_criacao
    case 'CATEGORIA': return c.categoria
    case 'ITEM - SINTOMA': return c.item_sintoma
    case 'DESCRIÇÃO DO SINTOMA': return c.descricao_sinalizacao
    case 'TIPO': return c.tipo
    case 'SISTEMA OFENSOR': return c.sistema_ofensor
    case 'VISÃO - IMPACTO': return c.visao_impacto
    case 'SITE': return c.site
    case 'IMPACTO': return c.impacto_uso
    case 'STATUS': case 'STATUS REAL': return c.status
    case 'FASE': return c.fase
    case 'RESPONSÁVEL': return c.responsavel
    case 'AÇÃO DE TRATATIVA': return c.tratativa
    case 'DATA INÍCIO': return d(c.data_inicio)
    case 'DATA FIM': case 'DATA_FIM': return d(c.data_fim)
    case 'DIAS TRATATIVA': case 'DIAS_TRATATIVA': return c.dias_tratativa == null ? '' : String(c.dias_tratativa)
    case 'OBSERVAÇÃO': return c.observacao
    case 'TICKET': return c.ticket
    case 'REINCIDENTE ?': return c.reincidente === true ? 'SIM' : c.reincidente === false ? 'NÃO' : ''
    case 'CHAMADO ANTERIOR': return c.chamado_anterior
    case 'EXPURGO': return c.expurgado ? 'SIM' : ''
    case 'JUSTIFICATIVA': return c.justificativa_expurgo
    case 'Status_Prazo': return c.prazo
    case 'SLA': return d(c.sla_gerado)
    case 'Empresa Responsável': return c.empresa_responsavel
    case 'MÊS_REF': return c.data_ref ? MESES[+c.data_ref.slice(5, 7) - 1] : ''
    case 'CLIENTE': return c.cliente
    default: return ''
  }
}
export const linhaBase = (c: Chamado) => CABECALHO_BASE.map((h) => valor(c, h))

/** Baixa a lista dada em Excel (.xlsx), no formato visual e com as 70 colunas da planilha original. */
export function baixarChamados(nome: string, lista: Chamado[]) {
  const blob = gerarXlsxChamados(CABECALHO_BASE, lista.map(linhaBase))
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome.replace(/\.csv$/i, '') + '.xlsx'
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

/** Busca TODOS os chamados (inclusive expurgados) e baixa no formato da planilha original. */
export async function exportarBaseCompleta(hoje: string): Promise<string | null> {
  const todos: Chamado[] = []
  for (let from = 0; ; from += 1000) {
    const r = await supabase.from('backlog_chamados').select('*').order('data_ref', { ascending: true }).order('id', { ascending: true }).range(from, from + 999)
    if (r.error) return 'Não consegui exportar a base: ' + r.error.message
    todos.push(...(r.data as Chamado[])); if ((r.data?.length || 0) < 1000) break
  }
  if (!todos.length) return 'A base de chamados está vazia.'
  baixarChamados(`base-chamados-${hoje}.csv`, todos)
  return null
}
