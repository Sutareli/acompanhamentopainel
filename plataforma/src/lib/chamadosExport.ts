import { supabase } from './supabase'
import { Chamado, MESES } from './chamados'
import { download, fmtDate, toCSV } from './rules'

/** Cabeçalho e ordem das colunas da planilha original de chamados. */
export const CABECALHO_BASE = ['ID', 'DATA IDENTIFICAÇÃO', 'RESPONSÁVEL ROCCO', 'SOLICITANTE', 'CATEGORIA', 'ITEM-SINTOMA', 'DESCRIÇÃO DO SINTOMA', 'AMBIENTES QUE DEVE APLICADO', 'TIPO', 'SITE', 'PRIORIZAÇÃO', 'STATUS', 'RESPONSÁVEL', 'DATA INÍCIO', 'TICKET', 'REINCIDENTE ?', 'EXPURGO', 'DATA_FIM', 'Status_Prazo', 'MÊS_REF', 'Laboratório Rocco', 'STATUS REAL', 'CLIENTE', 'SYSAID ID']

const d = (v?: string | null) => (v ? fmtDate(v) : '')
export function linhaBase(c: Chamado): (string | null | undefined)[] {
  const p = c.planilha || {}
  return [c.id_chamado, d(c.data_identificacao), c.responsavel_rocco, p.solicitante || c.responsavel_criacao, c.categoria, c.item_sintoma, c.descricao_sinalizacao || p.descricao, p.ambientes, c.tipo, c.site, p.priorizacao,
    c.status, c.responsavel, d(c.data_inicio || p.data_inicio), c.ticket || p.ticket, c.reincidente === true ? 'SIM' : c.reincidente === false ? 'NÃO' : '',
    c.expurgado ? 'SIM' : p.expurgo || '', d(c.data_fim || p.data_fim), c.prazo, c.data_ref ? MESES[+c.data_ref.slice(5, 7) - 1] : '', p.laboratorio, p.status_real || c.status, c.cliente, p.sysaid_id]
}
/** Baixa a lista dada no formato da planilha original (24 colunas). */
export const baixarChamados = (nome: string, lista: Chamado[]) => download(nome, toCSV([CABECALHO_BASE, ...lista.map(linhaBase)]))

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
