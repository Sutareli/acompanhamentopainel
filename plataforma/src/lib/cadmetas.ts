/** Cadastro de metas: regras puras (sem rede). Formatação igual ao Excel, leitura da planilha, resumo por pilar/cliente e geração do .xlsx. */
import type { AbaFormatada, CelF } from './xlsx'
import { ZipBuilder } from './zip'

export interface LinhaMeta {
  id?: number; linha: number
  campanha: string | null; kpi: string | null
  meta_num: number | null; meta_txt: string | null; meta_fmt: string | null
  mes: string | null; periodo: string | null; produto: string | null; tipo: string | null
  atualizado_em?: string; atualizado_por?: string | null
}
export interface ValorMeta { num: number | null; txt: string | null; fmt: string | null }

export const COLUNAS = ['Campanha WFM', 'KPI', 'Meta', 'Mês', 'Período Específico - Caso não seja mês fechado', 'Produto', 'Tipo '] as const

// ---------- formatação (igual ao que o Excel mostra) ----------
const casas = (fmt: string) => (/\.(0+)/.exec(fmt)?.[1].length ?? 0)
const ehPct = (fmt?: string | null) => !!fmt && /%/.test(fmt.replace(/"[^"]*"/g, ''))
const ehHora = (fmt?: string | null) => !!fmt && /(^|[^a-z])h+[^a-z]*:|\[h\]|mm:ss/i.test(fmt.replace(/"[^"]*"/g, '').replace(/\[\$[^\]]*\]/g, ''))
const ehData = (fmt?: string | null) => !!fmt && !ehHora(fmt) && /(d|y)/i.test(fmt.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, ''))
const virgula = (s: string) => s.replace('.', ',')

export function fmtHora(frac: number, comSegundos = true): string {
  const tot = Math.round(frac * 86400)
  const h = Math.floor(tot / 3600), m = Math.floor((tot % 3600) / 60), s = tot % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` + (comSegundos ? ':' + String(s).padStart(2, '0') : '')
}

/** Texto da meta como aparece no Excel. Vazio = sem meta. */
export function fmtMeta(v: ValorMeta | LinhaMeta): string {
  const num = 'num' in v ? v.num : v.meta_num, txt = 'txt' in v ? v.txt : v.meta_txt, fmt = ('fmt' in v ? v.fmt : v.meta_fmt) || 'General'
  if (txt !== null && txt !== undefined && txt !== '') return txt
  if (num === null || num === undefined) return ''
  if (ehPct(fmt)) return virgula((num * 100).toFixed(casas(fmt))) + '%'
  if (ehHora(fmt)) return fmtHora(num, /ss/.test(fmt))
  if (/^0(\.0+)?$/.test(fmt) || /^#,##0(\.0+)?$/.test(fmt)) return virgula(num.toFixed(casas(fmt)))
  const r = Number(num.toPrecision(10))
  return virgula(String(r))
}

/** Meta não informada: vazia ou só um traço. */
export function metaVazia(v: ValorMeta | LinhaMeta): boolean {
  const t = fmtMeta(v).trim()
  return t === '' || t === '—' || t === '–' || t === '-'
}

/** Interpreta o que a pessoa digitou. "85%" · "3,5%" · "00:04:30" · "4:30" · "650" · texto livre · vazio (sem meta).
 *  fmtAtual: formato da célula hoje — número sem % numa célula de % vira percentual (85 → 85%). */
export function parseMeta(entrada: string, fmtAtual?: string | null): ValorMeta {
  const s = entrada.trim()
  if (!s) return { num: null, txt: null, fmt: fmtAtual || null }
  const pct = /^(-?\d+(?:[.,]\d+)?)\s*%$/.exec(s)
  if (pct) { const d = pct[1].split(/[.,]/)[1]?.length ?? 0; return { num: Number(pct[1].replace(',', '.')) / 100, txt: null, fmt: d ? '0.' + '0'.repeat(Math.min(d, 4)) + '%' : '0%' } }
  const hora = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(s)
  if (hora) {
    const h = +hora[1], m = +hora[2], sec = hora[3] ? +hora[3] : 0
    return { num: (h * 3600 + m * 60 + sec) / 86400, txt: null, fmt: h >= 24 ? '[h]:mm:ss' : hora[3] ? 'h:mm:ss' : (ehHora(fmtAtual) && /ss/.test(fmtAtual || '') ? 'h:mm:ss' : 'h:mm') }
  }
  const n = /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : /^-?\d+(?:[.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN
  if (!isNaN(n)) {
    if (ehPct(fmtAtual)) { const d = s.split(/[.,]/)[1]?.length ?? 0; return { num: n / 100, txt: null, fmt: d ? '0.' + '0'.repeat(Math.min(d, 4)) + '%' : (fmtAtual as string) } }
    return { num: n, txt: null, fmt: ehHora(fmtAtual) || ehData(fmtAtual) ? 'General' : fmtAtual && /^0(\.0+)?$/.test(fmtAtual) ? fmtAtual : 'General' }
  }
  return { num: null, txt: s, fmt: fmtAtual || 'General' }
}

// ---------- indicadores sem meta nativa ----------
/** Indicador que não tem meta por natureza: conta como informado no cálculo. produto vazio = vale para todos os clientes. */
export interface Isento { id?: number; kpi: string; produto: string | null }
const chaveTxt = (s?: string | null) => (s || '').trim().toLowerCase()
/** A linha é de um indicador sem meta nativa? */
export function ehIsento(l: Pick<LinhaMeta, 'kpi' | 'produto'>, isentos: Isento[]): boolean {
  const k = chaveTxt(l.kpi); if (!k) return false
  return isentos.some((i) => chaveTxt(i.kpi) === k && (!i.produto || chaveTxt(i.produto) === chaveTxt(l.produto)))
}
/** Precisa de meta e está sem: vazia/traço e não é indicador sem meta nativa. */
export const faltaMeta = (l: LinhaMeta, isentos: Isento[]) => metaVazia(l) && !ehIsento(l, isentos)

// ---------- clientes e pilares ----------
/** Nome do cliente na tabela de resumo a partir do "Produto" da base. Produto novo: nome do jeito que veio, com iniciais maiúsculas. */
const CLIENTE: Record<string, string> = {
  'AGIBANK': 'Agibank', 'BACNCO PAN COB': 'Banco Pan Cobrança', 'BANCO PAN COB': 'Banco Pan Cobrança', 'BANCO PAN': 'Banco Pan', 'BAT': 'Bat', 'BMG': 'Bmg',
  'BRADESCO CONTESTAÇÃO': 'Bradesco Contestação', 'CAIXA': 'Caixa Seguros', 'ENEL': 'Enel', 'FISERV': 'Fiserv', 'GOL': 'Gol', 'KEETA': 'Keeta', 'NEO': 'Neoenergia',
  'NUBANK': 'Nubank SAC', 'NUBANK AG': 'Nubank AG', 'SABESP': 'Sabesp', 'SHOPEE': 'Shopee', 'SKY': 'Sky', 'SOMPO': 'Sompo', 'TIM': 'Tim Sac', 'XP': 'Xp',
}
const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
export const clienteDe = (produto?: string | null) => { const p = (produto || '').trim(); return p ? CLIENTE[p.toUpperCase()] ?? titulo(p) : '(sem produto)' }
export const pilarDe = (tipo?: string | null) => (tipo || '').trim().toUpperCase() || '—'
/** Pilar mais comum de cada produto (sem diferenciar maiúsculas): usado quando a linha vem com o Tipo vazio. */
export function mapaPilares(linhas: Pick<LinhaMeta, 'produto' | 'tipo'>[]): Map<string, string> {
  const cont = new Map<string, Map<string, number>>()
  for (const l of linhas) {
    const p = (l.produto || '').trim().toUpperCase(), t = (l.tipo || '').trim().toUpperCase(); if (!p || !t) continue
    const m = cont.get(p) || new Map<string, number>(); m.set(t, (m.get(t) || 0) + 1); cont.set(p, m)
  }
  return new Map([...cont.entries()].map(([p, m]) => [p, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]]))
}
/** Pilar da linha; se o Tipo estiver vazio, usa o pilar das outras linhas do mesmo produto. */
export const pilarDaLinha = (l: Pick<LinhaMeta, 'produto' | 'tipo'>, mapa: Map<string, string>) =>
  (l.tipo || '').trim() ? pilarDe(l.tipo) : mapa.get((l.produto || '').trim().toUpperCase()) ?? '—'

export interface LinhaResumo { pilar: string; cliente: string; indicadores: number; informadas: number; pct: number }
export interface Resumo { pilares: LinhaResumo[]; clientes: LinhaResumo[]; total: LinhaResumo }

/** Resumo: cada KPI conta uma vez por cliente; a meta vale como informada se PELO MENOS UMA campanha daquele KPI tiver meta (traço = sem meta).
 *  Indicadores sem meta nativa (isentos) contam como informados. */
export function resumir(linhas: LinhaMeta[], isentos: Isento[] = []): Resumo {
  const grupos = new Map<string, { pilar: string; cliente: string; kpis: Map<string, boolean> }>()
  const pilarPorProduto = mapaPilares(linhas)
  for (const l of linhas) {
    const kpi = (l.kpi || '').trim(); if (!kpi) continue
    const pilar = pilarDaLinha(l, pilarPorProduto), cliente = clienteDe(l.produto), chave = pilar + '|' + cliente
    let g = grupos.get(chave); if (!g) grupos.set(chave, (g = { pilar, cliente, kpis: new Map() }))
    const k = kpi.toLowerCase(); const ok = !faltaMeta(l, isentos)
    g.kpis.set(k, (g.kpis.get(k) ?? false) || ok)
  }
  const pct = (i: number, n: number) => (n ? i / n : 0)
  const clientes = [...grupos.values()].map((g) => { const n = g.kpis.size, i = [...g.kpis.values()].filter(Boolean).length; return { pilar: g.pilar, cliente: g.cliente, indicadores: n, informadas: i, pct: pct(i, n) } })
    .sort((a, b) => Number(a.pilar === '—') - Number(b.pilar === '—') || a.pilar.localeCompare(b.pilar) || a.cliente.localeCompare(b.cliente, 'pt-BR'))   // sem pilar ("—") vai para o fim
  const pilares = [...new Set(clientes.map((c) => c.pilar))].map((p) => {
    const cs = clientes.filter((c) => c.pilar === p); const n = cs.reduce((a, c) => a + c.indicadores, 0), i = cs.reduce((a, c) => a + c.informadas, 0)
    return { pilar: p, cliente: '', indicadores: n, informadas: i, pct: pct(i, n) }
  })
  const n = clientes.reduce((a, c) => a + c.indicadores, 0), i = clientes.reduce((a, c) => a + c.informadas, 0)
  return { pilares, clientes, total: { pilar: 'TOTAL', cliente: '', indicadores: n, informadas: i, pct: pct(i, n) } }
}
export const fmtPct1 = (v: number) => virgula((v * 100).toFixed(1)) + '%'

// ---------- leitura da planilha ----------
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
const serialParaISO = (n: number) => new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10)

/** Encontra a aba da base (cabeçalho com KPI e Meta; prefere a aba "base") e converte as linhas. */
export function linhasDaPlanilha(abas: AbaFormatada[]): { linhas: LinhaMeta[]; aba: string; avisos: string[] } {
  const cand = [...abas].sort((a, b) => (norm(b.nome) === 'base' ? 1 : 0) - (norm(a.nome) === 'base' ? 1 : 0))
  for (const a of cand) {
    const hi = a.linhas.slice(0, 15).findIndex((l) => l.some((c) => norm(c?.v) === 'kpi') && l.some((c) => norm(c?.v) === 'meta'))
    if (hi < 0) continue
    const cab = a.linhas[hi].map((c) => norm(c?.v))
    const col = (pred: (h: string) => boolean) => cab.findIndex(pred)
    const ix = {
      campanha: col((h) => h.startsWith('campanha')), kpi: col((h) => h === 'kpi'), meta: col((h) => h === 'meta'), mes: col((h) => h === 'mes'),
      periodo: col((h) => h.startsWith('periodo')), produto: col((h) => h.startsWith('produto')), tipo: col((h) => h === 'tipo' || h.startsWith('pilar')),
    }
    const avisos: string[] = []
    const faltam = Object.entries(ix).filter(([, i]) => i < 0).map(([k]) => k)
    if (faltam.length) avisos.push('Colunas não encontradas (ficarão vazias): ' + faltam.join(', ') + '.')
    const txt = (c?: CelF | null) => (c && c.v !== null && c.v !== '' ? String(c.v) : null)
    const linhas: LinhaMeta[] = []
    a.linhas.slice(hi + 1).forEach((l, k) => {
      const g = (i: number) => (i >= 0 ? l[i] : null)
      if (![ix.campanha, ix.kpi, ix.meta, ix.produto].some((i) => txt(g(i)))) return
      const m = g(ix.meta), mes = g(ix.mes)
      linhas.push({
        linha: k + 1, campanha: txt(g(ix.campanha)), kpi: txt(g(ix.kpi)),
        meta_num: m && typeof m.v === 'number' ? m.v : null, meta_txt: m && typeof m.v === 'string' && m.v !== '' ? m.v : null, meta_fmt: m?.f || null,
        mes: mes && typeof mes.v === 'number' && ehData(mes.f) ? serialParaISO(mes.v) : txt(mes),
        periodo: txt(g(ix.periodo)), produto: txt(g(ix.produto)), tipo: txt(g(ix.tipo)),
      })
    })
    return { linhas, aba: a.nome, avisos }
  }
  throw new Error('Não encontrei a aba da base: preciso de uma linha de cabeçalho com as colunas "KPI" e "Meta".')
}

export const fmtMes = (mes: string | null) => {
  if (!mes) return ''
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(mes)
  if (!d) return mes
  return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+d[2] - 1] + '/' + d[1]
}

// ---------- geração do .xlsx (download) ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
const letra = (i: number) => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s }
const EMBUTIDO: Record<string, number> = { General: 0, '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10, 'd-mmm': 16, 'h:mm': 20, 'h:mm:ss': 21, '[h]:mm:ss': 46 }

/** Monta o .xlsx: aba "base" (igual à planilha, metas com o formato original) e aba "Tabela" (resumo por pilar e cliente). */
export function gerarXlsx(linhas: LinhaMeta[], resumo: Resumo): Blob {
  // formatos → estilos
  const fmts: string[] = []; const idFmt = new Map<string, number>(); let prox = 164
  const xfIdx = new Map<string, number>()
  const xfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>', // 1 cabeçalho
    '<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>', // 2 %
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>', // 3 total
    '<xf numFmtId="164" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>', // 4 total %
    '<xf numFmtId="164" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>', // 5 % 100 verde
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>', // 6 % 0.0
  ]
  idFmt.set('0.0%', prox++); fmts.push('0.0%')
  const estilo = (fmt: string | null) => {
    const f = fmt || 'General'; if (f === 'General') return 0
    if (xfIdx.has(f)) return xfIdx.get(f)!
    let id = EMBUTIDO[f]; if (id === undefined) { if (!idFmt.has(f)) { idFmt.set(f, prox++); fmts.push(f) } id = idFmt.get(f)! }
    xfs.push(`<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`); xfIdx.set(f, xfs.length - 1); return xfs.length - 1
  }
  const cS = (r: number, c: number, v: string | null, s = 0) => (v === null || v === '' ? (s ? `<c r="${letra(c)}${r}" s="${s}"/>` : '') : `<c r="${letra(c)}${r}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`)
  const cN = (r: number, c: number, v: number, s = 0) => `<c r="${letra(c)}${r}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`

  // aba base
  const rowsB: string[] = [`<row r="1" ht="30" customHeight="1">${COLUNAS.map((h, i) => cS(1, i, h, 1)).join('')}</row>`]
  linhas.forEach((l, k) => {
    const r = k + 2; const cel: string[] = [cS(r, 0, l.campanha), cS(r, 1, l.kpi)]
    if (l.meta_txt) cel.push(cS(r, 2, l.meta_txt, estilo(l.meta_fmt)))
    else if (l.meta_num !== null) cel.push(cN(r, 2, l.meta_num, estilo(l.meta_fmt)))
    else if (l.meta_fmt && l.meta_fmt !== 'General') cel.push(`<c r="C${r}" s="${estilo(l.meta_fmt)}"/>`)
    const iso = l.mes && /^\d{4}-\d{2}-\d{2}$/.test(l.mes) ? l.mes : null
    cel.push(iso ? cN(r, 3, Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000 + 25569), estilo('d-mmm')) : cS(r, 3, l.mes))
    cel.push(cS(r, 4, l.periodo), cS(r, 5, l.produto), cS(r, 6, l.tipo))
    rowsB.push(`<row r="${r}">${cel.join('')}</row>`)
  })
  const ultima = linhas.length + 1
  const larg = [57.5, 38, 30, 12, 48.6, 24, 12]
  const sheetB = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rowsB.join('')}</sheetData><autoFilter ref="A1:G${ultima}"/></worksheet>`

  // aba Tabela (resumo)
  const rowsT: string[] = []; let r = 2
  const cab = (cols: string[]) => { rowsT.push(`<row r="${r}" ht="22" customHeight="1">${cols.map((h, i) => cS(r, i + 1, h, 1)).join('')}</row>`); r++ }
  const lin = (l: LinhaResumo, total = false) => {
    const sp = total ? 3 : 0, spp = total ? 4 : l.pct >= 0.99995 ? 5 : 6
    rowsT.push(`<row r="${r}">${cS(r, 1, l.pilar, sp)}${cS(r, 2, l.cliente, sp)}${cN(r, 3, l.indicadores, sp)}${cN(r, 4, l.informadas, sp)}${cN(r, 5, l.pct, spp)}</row>`); r++
  }
  cab(['Pilar', '', 'Quantidade de Indicadores', 'Metas informadas', '% Metas informadas'])
  resumo.pilares.forEach((p) => lin(p)); lin(resumo.total, true); r++
  cab(['Pilar', 'Cliente', 'Quantidade de Indicadores', 'Metas informadas', '% Metas informadas'])
  resumo.clientes.forEach((c) => lin(c)); lin(resumo.total, true)
  const sheetT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><cols><col min="1" max="1" width="3" customWidth="1"/><col min="2" max="2" width="10" customWidth="1"/><col min="3" max="3" width="28" customWidth="1"/><col min="4" max="6" width="24" customWidth="1"/></cols><sheetData>${rowsT.join('')}</sheetData></worksheet>`

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((f) => `<numFmt numFmtId="${idFmt.get(f)}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF00B050"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F0647"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFBFBFBF"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`
  const z = new ZipBuilder()
  z.addTexto('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
  z.addTexto('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  z.addTexto('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="base" sheetId="1" r:id="rId1"/><sheet name="Tabela" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">base!$A$1:$G$' + ultima + '</definedName></definedNames></workbook>')
  z.addTexto('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
  z.addTexto('xl/styles.xml', styles)
  z.addTexto('xl/worksheets/sheet1.xml', sheetB)
  z.addTexto('xl/worksheets/sheet2.xml', sheetT)
  return new Blob([z.fechar()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
