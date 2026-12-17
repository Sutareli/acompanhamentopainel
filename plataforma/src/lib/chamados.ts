/** Base de chamados da "Análise de chamados": leitura do CSV da planilha, normalização e agregações (funções puras). */
export interface Chamado {
  id: string; id_chamado: string | null; data_identificacao: string | null; data_ref: string
  categoria: string | null; subcategoria: string | null; tipo: string | null; item_sintoma: string | null
  sistema_ofensor: string | null; cliente: string | null; site: string | null; status: string | null; prazo: string | null; reincidente?: boolean | null
  responsavel: string | null; empresa_responsavel: string | null; responsavel_rocco: string | null; fase: string | null
  // Campos do cadastro pela plataforma (migração 046); ficam vazios nos chamados importados da planilha
  origem?: 'importado' | 'app'; responsavel_criacao?: string | null; descricao_sinalizacao?: string | null; visao_impacto?: string | null; impacto_uso?: string | null
  tratativa?: string | null; ticket?: string | null; observacao?: string | null; data_inicio?: string | null; sla_gerado?: string | null; data_fim?: string | null
  planilha?: Record<string, string> | null
  dias_tratativa?: number | null; chamado_anterior?: string | null; expurgado?: boolean; justificativa_expurgo?: string | null; criado_por?: string | null
}
export const STATUS_CHAMADO = ['1 - A iniciar', '2 - Em andamento', '3 - Concluído', '4 - Suspenso', '5 - Cancelado', '6 - Improcedente']
/** Chamado ainda em aberto (não concluído, suspenso, cancelado nem improcedente). */
export const chamadoAberto = (c: { status: string | null }) => !!c.status && (/^\s*[12]\s*-/.test(c.status) || /(a iniciar|andamento)/i.test(c.status))
/** Nome sem acento e em minúsculas, para casar "Laís Carvalho" com "Lais Carvalho". */
export const normNome = (t: string | null | undefined) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
/** Valores únicos (sem diferenciar maiúsculas/acentos), mantendo a grafia mais frequente; em ordem alfabética. */
export function opcoesUnicas(vals: (string | null | undefined)[]): string[] {
  const m = new Map<string, Map<string, number>>()
  for (const v of vals) { const t = (v || '').trim(); if (!t) continue; const k = normNome(t); const g = m.get(k) || new Map<string, number>(); g.set(t, (g.get(t) || 0) + 1); m.set(k, g) }
  return [...m.values()].map((g) => [...g.entries()].sort((a, b) => b[1] - a[1])[0][0]).sort((a, b) => a.localeCompare(b, 'pt-BR'))
}
export type ChamadoImport = Omit<Chamado, 'id'>

export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const MESES_LONGOS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const mesKey = (d: string) => d.slice(0, 7)
export const mesLabel = (k: string) => `${MESES[+k.slice(5, 7) - 1]}/${k.slice(2, 4)}`
export const mesAnterior = (k: string) => { const y = +k.slice(0, 4), m = +k.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` }
export const diasNoMes = (k: string) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0)).getUTCDate()

/** Quinzena do dia de referência: 1 = dias 1 a 15 · 2 = dia 16 até o fim do mês. */
export const quinzenaDe = (ref: string) => (+ref.slice(8, 10) <= 15 ? 1 : 2)
/** Semanas do mês (segunda a domingo; a 1ª e a última podem ser parciais). */
export function semanasDoMes(mes: string) {
  const dim = diasNoMes(mes), pri = (new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 1, 1)).getUTCDay() + 6) % 7 // 0 = segunda
  const n = Math.floor((dim - 1 + pri) / 7) + 1
  return Array.from({ length: n }, (_, i) => ({ n: i + 1, ini: Math.max(1, i * 7 - pri + 1), fim: Math.min(dim, (i + 1) * 7 - pri) }))
}
export const semanaDe = (ref: string) => {
  const pri = (new Date(Date.UTC(+ref.slice(0, 4), +ref.slice(5, 7) - 1, 1)).getUTCDay() + 6) % 7
  return Math.floor((+ref.slice(8, 10) - 1 + pri) / 7) + 1
}

// ---------------- CSV ----------------
/** Lê CSV (separador , ; ou tab detectado na 1ª linha; aspas duplas; quebras de linha dentro de aspas). */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/, 1)[0] || ''
  let inQ = false; const cnt: Record<string, number> = { ';': 0, ',': 0, '\t': 0 }
  for (const ch of first) { if (ch === '"') inQ = !inQ; else if (!inQ && ch in cnt) cnt[ch]++ }
  const delim = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []; let row: string[] = [], f = ''; inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else inQ = false } else f += c
    } else if (c === '"') inQ = true
    else if (c === delim) { row.push(f); f = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = [] }
    else f += c
  }
  row.push(f); if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

export const hnorm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const clean = (s: string | undefined) => { const t = (s ?? '').replace(/​/g, '').trim(); return t === '' ? null : t }

/** dd/mm/aaaa, aaaa-mm-dd (com ou sem hora) ou número de série do Excel → aaaa-mm-dd. */
export function parseData(v: string | undefined): string | null {
  const s = (v ?? '').trim(); if (!s) return null
  let y: number, m: number, d: number, r: RegExpMatchArray | null
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +r[1]; m = +r[2]; d = +r[3] }
  else if ((r = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) { d = +r[1]; m = +r[2]; y = +r[3]; if (y < 100) y += 2000 }
  else if (/^\d{5}(\.\d+)?$/.test(s)) { const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000); y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate() }
  else return null
  if (y < 1990 || y > 2100) return null   // ano com erro de digitação (ex.: 12/11/206)
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
export const mesNum = (v: string | undefined): number | null => {
  const s = hnorm(v ?? ''); if (!s) return null
  if (/^\d{1,2}$/.test(s) && +s >= 1 && +s <= 12) return +s
  const i = MESES.findIndex((m) => m.toLowerCase() === s); if (i >= 0) return i + 1
  const j = MESES_LONGOS.indexOf(s); return j >= 0 ? j + 1 : null
}
/** Tipos em CAIXA ALTA ("CONFIGURAÇÃO") viram "Configuração", para somar com a grafia normal. */
const tipoNorm = (t: string | null) => (t && t.length > 1 && t === t.toLocaleUpperCase('pt-BR') ? t.charAt(0) + t.slice(1).toLocaleLowerCase('pt-BR') : t)

export interface Leitura { rows: ChamadoImport[]; ignoradas: number; avisos: string[]; erro: string | null }
/** Converte a aba "base" exportada em CSV (cabeçalhos originais) nas linhas da tabela backlog_chamados. */
export function lerBase(text: string): Leitura {
  const t = parseCsv(text)
  if (t.length < 2) return { rows: [], ignoradas: 0, avisos: [], erro: 'O arquivo está vazio ou sem linhas de dados.' }
  const idx: Record<string, number> = {}
  t[0].forEach((h, i) => { const k = hnorm(h); if (k && !(k in idx)) idx[k] = i })
  const g = (r: string[], k: string) => (k in idx ? r[idx[k]] : undefined)
  if (!('dataidentificacao' in idx) && !('mesref' in idx)) return { rows: [], ignoradas: 0, avisos: [], erro: 'Não encontrei as colunas "DATA IDENTIFICAÇÃO" ou "MÊS_REF". Exporte a aba "base" com a linha de cabeçalhos original.' }
  const faltam = ['categoria', 'subcategoria', 'tipo', 'tratadodentrodoprazo'].filter((k) => !(k in idx))
  const rows: ChamadoImport[] = []; let ignoradas = 0; let semRef = 0
  for (const r of t.slice(1)) {
    const ident = parseData(g(r, 'dataidentificacao'))
    let ref: string | null = null
    const mm = mesNum(g(r, 'mesref')), dd = +(g(r, 'dia') || 0)
    if (mm && dd >= 1) {
      const ano = +(clean(g(r, 'anoref')) || (ident ? ident.slice(0, 4) : 0))
      if (ano && dd <= diasNoMes(`${ano}-${String(mm).padStart(2, '0')}`)) ref = `${ano}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
    }
    if (!ref) { ref = ident; if (ident && mm) semRef++ }
    if (!ref) { ignoradas++; continue }
    // prazo: a planilha calcula "Status_Prazo" (é ela que alimenta os gráficos do Resumo Mês, inclusive para os pendentes); sem essa coluna, usa "TRATADO DENTRO DO PRAZO?"
    const prazoRaw = (clean(g(r, 'statusprazo')) || clean(g(r, 'tratadodentrodoprazo')) || '').toLowerCase()
    const reincRaw = hnorm(clean(g(r, 'reincidente')) || '')   // "REINCIDENTE ?": SIM / NÃO
    rows.push({
      id_chamado: clean(g(r, 'id')), data_identificacao: ident, data_ref: ref,
      categoria: clean(g(r, 'categoria')), subcategoria: clean(g(r, 'subcategoria')), tipo: tipoNorm(clean(g(r, 'tipo'))),
      item_sintoma: clean(g(r, 'itemsintoma')), sistema_ofensor: clean(g(r, 'sistemaofensor')), cliente: clean(g(r, 'cliente')),
      site: clean(g(r, 'site')), status: clean(g(r, 'status')),
      responsavel: clean(g(r, 'responsavel')), empresa_responsavel: clean(g(r, 'empresaresponsavel')), responsavel_rocco: clean(g(r, 'responsavelrocco')), fase: clean(g(r, 'fase')),
      prazo: prazoRaw === 'dentro do prazo' ? 'Dentro do prazo' : prazoRaw === 'fora do prazo' ? 'Fora do prazo' : null,
      planilha: extrasPlanilha(r, g),
      reincidente: 'reincidente' in idx ? (reincRaw === '' ? null : reincRaw === 'sim') : null,
    })
  }
  const avisos: string[] = []
  if (!('reincidente' in idx)) avisos.push('Sem a coluna "REINCIDENTE ?": o gráfico de reincidentes do Resumo do mês ficará zerado.')
  if (!('statusprazo' in idx)) avisos.push('Sem a coluna "Status_Prazo": o prazo vem de "TRATADO DENTRO DO PRAZO?" (que a planilha não usa nos gráficos e costuma estar vazio) e os pendentes não entram em "Pendentes no prazo". Exporte a base com a coluna Status_Prazo.')
  const semResp = ['responsavel', 'empresaresponsavel', 'responsavelrocco'].filter((k) => !(k in idx))
  if (semResp.length) avisos.push('Sem as colunas de responsável (' + semResp.join(', ') + '): o detalhamento “Quem é responsável” ficará incompleto. Use o CSV com RESPONSÁVEL, EMPRESA RESPONSÁVEL e RESPONSÁVEL ROCCO.')
  if (faltam.length) avisos.push('Colunas não encontradas (ficarão vazias): ' + faltam.join(', ') + '.')
  if (ignoradas) avisos.push(`${ignoradas} linha(s) sem data válida foram ignoradas.`)
  if (semRef) avisos.push(`${semRef} linha(s) com MÊS_REF/DIA inválidos usaram a data de identificação.`)
  return { rows, ignoradas, avisos, erro: rows.length ? null : 'Nenhuma linha com data válida foi encontrada.' }
}

/** Colunas da planilha que o painel não usa nos gráficos; guardadas à parte para a exportação completa da base. */
const EXTRAS: [string, string][] = [['solicitante', 'solicitante'], ['descricaodosintoma', 'descricao'], ['ambientesquedeveaplicado', 'ambientes'], ['priorizacao', 'priorizacao'], ['datainicio', 'data_inicio'], ['ticket', 'ticket'], ['expurgo', 'expurgo'], ['datafim', 'data_fim'], ['laboratoriorocco', 'laboratorio'], ['statusreal', 'status_real'], ['sysaidid', 'sysaid_id']]
function extrasPlanilha(r: string[], g: (r: string[], k: string) => string | undefined): Record<string, string> | null {
  const o: Record<string, string> = {}
  for (const [col, chave] of EXTRAS) {
    const v = clean(g(r, col)); if (!v) continue
    o[chave] = chave === 'data_inicio' || chave === 'data_fim' ? parseData(v) || v : v
  }
  return Object.keys(o).length ? o : null
}

// ---------------- agregações ----------------
export const noPrazo = (c: Chamado) => (c.prazo || '').trim().toLowerCase() === 'dentro do prazo'
const k = (s: string | null) => (s ?? '').trim().toLowerCase()
export interface Barra { nome: string; qtd: number }
/** Contagem por rótulo (sem diferenciar maiúsculas), maior → menor; vazios vão para `vazios`. */
export function contar(items: Chamado[], f: (c: Chamado) => string | null): { barras: Barra[]; vazios: number } {
  const m = new Map<string, Barra>(); let vazios = 0
  for (const c of items) {
    const v = f(c); if (!v || !v.trim()) { vazios++; continue }
    const key = k(v); const b = m.get(key)
    if (b) b.qtd++; else m.set(key, { nome: v.trim(), qtd: 1 })
  }
  return { barras: [...m.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt-BR')), vazios }
}
/** Pareto: barras já ordenadas + % acumulado sobre o total das barras. */
export function pareto(barras: Barra[]) {
  const total = barras.reduce((a, b) => a + b.qtd, 0); let ac = 0
  return barras.map((b) => { ac += b.qtd; return { ...b, pct: total ? (b.qtd / total) * 100 : 0, acum: total ? (ac / total) * 100 : 0 } })
}
/** Pareto comparativo (mês anterior × mês atual): une as categorias dos dois meses (sem diferenciar maiúsculas), ordena pelo mês ATUAL
 *  (maior → menor; empate e categorias que só existiam no mês anterior pelo anterior) e calcula o % acumulado do mês atual. */
export interface BarraComp { nome: string; atual: number; anterior: number; delta: number; acum: number }
export function compararPareto(atual: Barra[], anterior: Barra[]): BarraComp[] {
  const m = new Map<string, { nome: string; atual: number; anterior: number }>()
  for (const b of atual) { const key = k(b.nome); const o = m.get(key); if (o) o.atual += b.qtd; else m.set(key, { nome: b.nome.trim(), atual: b.qtd, anterior: 0 }) }
  for (const b of anterior) { const key = k(b.nome); const o = m.get(key); if (o) o.anterior += b.qtd; else m.set(key, { nome: b.nome.trim(), atual: 0, anterior: b.qtd }) }
  const L = [...m.values()].sort((a, b) => b.atual - a.atual || b.anterior - a.anterior || a.nome.localeCompare(b.nome, 'pt-BR'))
  const total = L.reduce((s, x) => s + x.atual, 0); let ac = 0
  return L.map((x) => { ac += x.atual; return { ...x, delta: x.atual - x.anterior, acum: total ? (ac / total) * 100 : 0 } })
}
export function porDia(items: Chamado[], mes: string): number[] {
  const a = new Array(diasNoMes(mes)).fill(0)
  for (const c of items) if (mesKey(c.data_ref) === mes) a[+c.data_ref.slice(8, 10) - 1]++
  return a
}
export interface KpiMes { total: number; noPrazo: number; pctPrazo: number | null; tipos: number; subcategorias: number; improcedentes: number }
/** Regras da planilha (Resumo_BackLog.xlsm): só entram os status A iniciar, Em andamento, Concluído e Suspenso (Cancelado e Improcedente ficam fora);
 *  concluídos = Concluído + Suspenso; "no prazo" = Concluído com Status_Prazo exatamente "Dentro do prazo"; pendentes = demais status. */
export const improcedente = (c: Chamado) => /improced|cancel/i.test(c.status || '')
export const concluido = (c: Chamado) => /conclu|suspens/i.test(c.status || '')
export const noPrazoPlan = (c: Chamado) => /conclu/i.test(c.status || '') && (c.prazo || '').trim().toLowerCase() === 'dentro do prazo'
/** Fora do prazo e pendentes (mesmas regras da planilha; Cancelado/Improcedente nunca entram). */
export const foraPrazo = (c: Chamado) => !improcedente(c) && (c.prazo || '').trim().toLowerCase() === 'fora do prazo'
export const pendente = (c: Chamado) => !improcedente(c) && !/conclu/i.test(c.status || '')
export function kpis(todos: Chamado[]): KpiMes {
  const items = todos.filter((c) => !improcedente(c))
  const total = items.length, conc = items.filter(concluido).length, np = items.filter(noPrazoPlan).length
  return { total, noPrazo: np, pctPrazo: conc ? np / conc : null, tipos: contar(items, (c) => c.tipo).barras.length, subcategorias: contar(items, (c) => c.subcategoria).barras.length, improcedentes: todos.length - total }
}

export interface ResumoMes { mes: string; casos: number; concluidos: number; pctConcluidos: number | null; noPrazo: number; pctNoPrazo: number | null; pendentes: number; pendNoPrazo: number; pctPendNoPrazo: number | null; reincidentes: number; pctReincidentes: number | null; improcedentes: number }
/** Os quatro gráficos do "Resumo Mês" da planilha, para cada mês pedido. Reincidentes: contados entre todos os casos; o % usa os concluídos como base (como na planilha). */
export function resumoMes(rows: Chamado[], meses: string[]): ResumoMes[] {
  return meses.map((mes) => {
    const todos = rows.filter((r) => mesKey(r.data_ref) === mes)
    const x = todos.filter((c) => !improcedente(c)), conc = x.filter(concluido), pend = x.filter((c) => !concluido(c))
    const np = conc.filter(noPrazoPlan).length, pnp = pend.filter((c) => (c.prazo || '').trim().toLowerCase() === 'dentro do prazo').length, re = x.filter((c) => c.reincidente === true).length
    const f = (a: number, b: number) => (b ? a / b : null)
    return { mes, casos: x.length, concluidos: conc.length, pctConcluidos: f(conc.length, x.length), noPrazo: np, pctNoPrazo: f(np, conc.length), pendentes: pend.length, pendNoPrazo: pnp, pctPendNoPrazo: f(pnp, pend.length), reincidentes: re, pctReincidentes: f(re, conc.length), improcedentes: todos.length - x.length }
  })
}

// ---------------- responsabilidade e chamados abertos ----------------
/** Chamado aberto = ainda sem desfecho: A iniciar, Em andamento ou Suspenso (fora: Concluído, Cancelado e Improcedente). */
export const aberto = (c: Chamado) => !!(c.status || '').trim() && !/conclu|cancel|improced/i.test(c.status || '')
export const statusNome = (c: Chamado) => (c.status || '').replace(/^\s*\d+\s*-\s*/, '').trim() || '—'
export const SEM_RESP = '(não informado)'
export const empresaDe = (c: Chamado) => (c.empresa_responsavel || '').trim() || SEM_RESP
export const respDe = (c: Chamado) => (c.responsavel || '').trim() || SEM_RESP
export const roccoDe = (c: Chamado) => (c.responsavel_rocco || '').trim() || SEM_RESP
export function diasEmAberto(c: Chamado, hoje: string): number {
  const d = c.data_identificacao || c.data_ref
  return Math.max(0, Math.round((Date.parse(hoje + 'T12:00:00Z') - Date.parse(d + 'T12:00:00Z')) / 86400000))
}
export interface Grupo { nome: string; total: number; abertos: number; noPrazo: number; comPrazo: number }
/** Agrupa por chave e devolve total, abertos e % no prazo (ordenado do maior para o menor total). */
export function agrupar(items: Chamado[], chave: (c: Chamado) => string): Grupo[] {
  const m = new Map<string, Grupo>()
  for (const c of items) {
    const k = chave(c); const g = m.get(k) || { nome: k, total: 0, abertos: 0, noPrazo: 0, comPrazo: 0 }
    g.total++; if (aberto(c)) g.abertos++
    if (c.prazo) { g.comPrazo++; if (noPrazo(c)) g.noPrazo++ }
    m.set(k, g)
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome))
}
