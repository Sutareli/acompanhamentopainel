import { ZipBuilder } from './zip'

/** Gerador do .xlsx da base de chamados: cabeçalho roxo com filtro, linhas alternadas, datas e números de verdade, 1ª linha e 1ª coluna fixas. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
const letra = (i: number) => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s }

const LONGAS: Record<string, number> = {
  'ITEM - SINTOMA': 32, 'DESCRIÇÃO DO SINTOMA': 44, 'AMBIENTES QUE DEVE APLICADO': 22, CATEGORIA: 26, 'SISTEMA OFENSOR': 24, CAUSA: 28, IMPACTO: 18,
  'AÇÃO DE TRATATIVA': 34, 'PRÓXIMOS PASSOS': 30, 'OBSERVAÇÃO': 30, JUSTIFICATIVA: 26, SOLICITANTE: 22, 'RESPONSÁVEL': 22, 'RESPONSÁVEL ROCCO': 22,
  Caminho: 22, 'VISÃO - IMPACTO': 16, 'Empresa Responsável': 18, 'Laboratório Rocco': 18, 'TRATADO DENTRO DO PRAZO?': 16, CLIENTE: 18,
}
const ESQUERDA = new Set(['ITEM - SINTOMA', 'DESCRIÇÃO DO SINTOMA', 'CAUSA', 'AÇÃO DE TRATATIVA', 'PRÓXIMOS PASSOS', 'OBSERVAÇÃO', 'JUSTIFICATIVA', 'Caminho'])

const serial = (y: number, m: number, d: number): number | null => {
  const t = new Date(Date.UTC(y, m - 1, d)); if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || y < 1990 || y > 2100) return null
  return Math.round(t.getTime() / 86400000) + 25569
}
function dataSerial(v: string): number | null {
  let r: RegExpMatchArray | null
  if ((r = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return serial(+r[3], +r[2], +r[1])
  if ((r = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/))) return serial(+r[1], +r[2], +r[3])
  return null
}

export function gerarXlsxChamados(cab: string[], linhas: (string | null | undefined)[][], nomeAba = 'base'): Blob {
  // estilos: 0 padrão · 1 cabeçalho · corpo = (data? 2 : texto centro/esquerda) × (faixa clara/escura)
  // 2 centro · 3 centro faixa · 4 esquerda · 5 esquerda faixa · 6 data · 7 data faixa · 8 ID(azul) · 9 ID faixa
  const xf = (fonte: number, fill: number, h: string, fmt = 0) => `<xf numFmtId="${fmt}" fontId="${fonte}" fillId="${fill}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"${fmt ? ' applyNumberFormat="1"' : ''}><alignment horizontal="${h}" vertical="center"/></xf>`
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    xf(2, 0, 'center'), xf(2, 3, 'center'), xf(2, 0, 'left'), xf(2, 3, 'left'), xf(2, 0, 'center', 14), xf(2, 3, 'center', 14), xf(3, 0, 'center'), xf(3, 3, 'center'),
  ]
  const n = linhas.length, ultima = n + 1, ult = letra(cab.length - 1)
  const celula = (r: number, c: number, bruto: string | null | undefined): string => {
    const faixa = r % 2 === 1 ? 1 : 0   // linhas ímpares (3, 5, …) com a faixa cinza, como na planilha original
    const h = cab[c], ref = `${letra(c)}${r}`
    const v = (bruto ?? '').trim()
    if (h === 'ID') return v ? (/^\d+$/.test(v) ? `<c r="${ref}" s="${8 + faixa}"><v>${v}</v></c>` : `<c r="${ref}" s="${8 + faixa}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`) : `<c r="${ref}" s="${8 + faixa}"/>`
    if (!v) return `<c r="${ref}" s="${(ESQUERDA.has(h) ? 4 : 2) + faixa}"/>`
    const ds = dataSerial(v); if (ds !== null) return `<c r="${ref}" s="${6 + faixa}"><v>${ds}</v></c>`
    if (/^-?(0|[1-9]\d{0,14})$/.test(v)) return `<c r="${ref}" s="${(ESQUERDA.has(h) ? 4 : 2) + faixa}"><v>${v}</v></c>`
    return `<c r="${ref}" s="${(ESQUERDA.has(h) ? 4 : 2) + faixa}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
  }
  const rows: string[] = [`<row r="1" ht="30" customHeight="1">${cab.map((h, i) => `<c r="${letra(i)}1" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(h)}</t></is></c>`).join('')}</row>`]
  linhas.forEach((l, k) => { const r = k + 2; rows.push(`<row r="${r}">${cab.map((_, c) => celula(r, c, l[c])).join('')}</row>`) })
  const cols = cab.map((h, i) => `<col min="${i + 1}" max="${i + 1}" width="${h === 'ID' ? 9 : LONGAS[h] ?? Math.max(12, Math.min(20, h.length + 4))}" customWidth="1"/>`).join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A1:${ult}${ultima}"/></worksheet>`
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF2E2A7A"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FF3B3BC4"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3B0A8A"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const z = new ZipBuilder()
  z.addTexto('[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
  z.addTexto('_rels/.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  z.addTexto('xl/workbook.xml', X + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(nomeAba)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${esc(nomeAba)}!$A$1:$${ult}$${ultima}</definedName></definedNames></workbook>`)
  z.addTexto('xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
  z.addTexto('xl/styles.xml', styles)
  z.addTexto('xl/worksheets/sheet1.xml', sheet)
  return new Blob([z.fechar()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
