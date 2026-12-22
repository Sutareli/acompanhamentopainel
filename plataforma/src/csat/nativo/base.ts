/**
 * C-SAT Rocco · cálculo nativo da base (sem o motor de planilha).
 * Reproduz, coluna a coluna, as fórmulas calculadas da tabela tbAvaliacoes (nomes de coluna idênticos aos da planilha),
 * para poder conferir os resultados contra o motor atual (ver conferir.ts).
 */
import { Esc, serialDe, dataDe, toStr, numTexto, parseNum } from '../motor/valores'
import type { Linha } from '../dados'

export interface EntradaBase { id: number; linha: Linha; cat_manual: string | null }
export interface Cadastros {
  hier: Record<'Matrícula' | 'Nome' | 'Site' | 'Supervisor' | 'Coordenador' | 'Gerente' | 'Superintendente' | 'Diretoria', { colab: string; staff: string }>
  regras: { palavra: Esc; categoria: Esc }[]
  categorias: { categoria: Esc; tipo: Esc }[]
  clientes: { cliente: Esc; empresa: Esc; diretor: Esc }[]
  campanhas: { campanha: Esc; empresa: Esc; diretor: Esc }[]
  sites: { sigla: Esc; site: Esc }[]
  termos?: Esc[]   // tbTermos (Regras, coluna M, linhas 6–37), na posição da tabela
}
export type Quadro = Esc[][]   // linha 0 = cabeçalho

/* ───────── utilitários com a semântica do Excel ───────── */
/** TRIM do Excel: tira as pontas e reduz espaços internos repetidos a um só */
export const trim = (s: string) => s.replace(/^ +| +$/g, '').replace(/ {2,}/g, ' ')
const txt = (v: Esc) => { const t = toStr(v); return typeof t === 'string' ? t : '' }
const vazio = (v: Esc) => v === null || v === ''
const saida = (v: Esc): Esc => (v === null ? 0 : v)   // INDEX de célula vazia devolve 0
const minus = (s: string) => s.toLowerCase()
/** padrão com curingas do Excel (* ? ~) → RegExp */
const cacheCuringa = new Map<string, RegExp>()
function curinga(p: string, inteiro: boolean): RegExp {
  const ck = (inteiro ? '1' : '0') + p, achado = cacheCuringa.get(ck)
  if (achado) return achado
  if (cacheCuringa.size > 20000) cacheCuringa.clear()
  let r = ''
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]
    if (ch === '~' && i + 1 < p.length && /[*?~]/.test(p[i + 1])) { r += '\\' + p[++i]; continue }
    r += ch === '*' ? '[\\s\\S]*' : ch === '?' ? '[\\s\\S]' : ch.replace(/[.+^${}()|[\]\\\/-]/g, '\\$&')
  }
  const re = new RegExp(inteiro ? '^' + r + '$' : r, 'i')
  cacheCuringa.set(ck, re)
  return re
}
const temCuringa = (p: string) => /[*?~]/.test(p)
/** SEARCH(chave; texto) > 0 */
export const procura = (chave: string, texto: string) => (temCuringa(chave) ? curinga(chave, false).test(texto) : minus(texto).includes(minus(chave)))
/** igualdade usada por COUNTIF/MATCH com texto (sem diferenciar maiúsculas, com curingas) */
const igualTxt = (padrao: string, valor: string) => (temCuringa(padrao) ? curinga(padrao, true).test(valor) : minus(padrao) === minus(valor))
const proper = (s: string) => s.toLowerCase().replace(/(^|[^a-zA-ZÀ-ÿ])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase())

/** MATCH(valor; coluna; 0) numa lista de células: devolve a posição (1 = primeira) ou 0 */
function acha(valor: Esc, col: Esc[]): number {
  if (typeof valor === 'number') { const i = col.findIndex((x) => typeof x === 'number' && x === valor); return i + 1 }
  const t = txt(valor)
  const i = col.findIndex((x) => typeof x === 'string' && igualTxt(t, x))
  return i + 1
}

/**
 * MATCH indexado: dá exatamente a mesma resposta de acha(valor, col), mas monta o índice uma vez só.
 * Antes, cada resposta da base varria o quadro inteiro (~20 mil linhas), o que travava o navegador à medida que a base crescia.
 */
export function achaIndexado(col: Esc[]): (valor: Esc) => number {
  const num = new Map<number, number>(), tx = new Map<string, number>()
  col.forEach((x, i) => {
    if (typeof x === 'number') { if (!num.has(x)) num.set(x, i + 1) }
    else if (typeof x === 'string') { const k = minus(x); if (!tx.has(k)) tx.set(k, i + 1) }
  })
  return (valor: Esc) => {
    if (typeof valor === 'number') return num.get(valor) ?? 0
    const t = txt(valor)
    return temCuringa(t) ? acha(valor, col) : tx.get(minus(t)) ?? 0
  }
}
export const achaLinear = (valor: Esc, col: Esc[]) => acha(valor, col)
/**
 * COUNTIF(chaves até aqui; chave): quantas chaves já vistas (incluindo esta) são iguais à atual.
 * Mesmo resultado da comparação com todas as anteriores, mas por contagem (antes era quadrático no tamanho da base).
 */
export function contadorDeIguais() {
  const lista: string[] = [], cont = new Map<string, number>(), porTam = new Map<number, string[]>()
  return (chave: string) => {
    lista.push(chave)
    const tam = porTam.get(chave.length); if (tam) tam.push(chave); else porTam.set(chave.length, [chave])
    const k = minus(chave); cont.set(k, (cont.get(k) ?? 0) + 1)
    if (!temCuringa(chave)) return cont.get(k)!
    const re = curinga(chave, true)
    // sem "*", o padrão só casa com textos do mesmo tamanho ("?" vale 1 caractere; "~x" é 1 caractere literal)
    let estrela = false, efetivo = 0
    for (let i = 0; i < chave.length; i++) { if (chave[i] === '~' && i + 1 < chave.length && /[*?~]/.test(chave[i + 1])) { i++; efetivo++ } else if (chave[i] === '*') estrela = true; else efetivo++ }
    if (!estrela) return (porTam.get(efetivo) ?? []).filter((x) => re.test(x)).length
    return lista.filter((x) => re.test(x)).length
  }
}

const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const p2 = (n: number) => String(n).padStart(2, '0')

export type Calculada = Record<string, Esc>

export function calcularBase(base: EntradaBase[], quadros: { colab: Quadro; staff: Quadro }, cad: Cadastros): Calculada[] {
  /* colunas da hierarquia (nº da coluna no quadro, 0 = não encontrada) */
  const col = (q: Quadro, nome: string) => { if (!nome || !q[0]) return 0; const i = q[0].findIndex((x) => typeof x === 'string' && igualTxt(nome, x)); return i + 1 }
  const H = Object.fromEntries(Object.entries(cad.hier).map(([k, v]) => [k, { c: col(quadros.colab, v.colab), s: col(quadros.staff, v.staff) }])) as Record<string, { c: number; s: number }>
  const colunaMat = (q: Quadro, n: number) => (n ? q.map((l) => l[n - 1] ?? null) : [])
  const matC = colunaMat(quadros.colab, H['Matrícula'].c), matS = colunaMat(quadros.staff, H['Matrícula'].s)
  const achaC = achaIndexado(matC), achaS = achaIndexado(matS)

  const out: Calculada[] = []
  const vistoUser = new Set<string>()
  const contaChave = contadorDeIguais(), contaComent = contadorDeIguais()
  const achaSite = achaIndexado(cad.sites.map((s) => s.sigla)), achaCamp = achaIndexado(cad.campanhas.map((c) => c.campanha))
  const achaCli = achaIndexado(cad.clientes.map((c) => c.cliente)), achaCat = achaIndexado(cad.categorias.map((c) => c.categoria))

  base.forEach((b, i) => {
    const L = b.linha, g = (k: string) => (L[k] ?? null) as Esc
    const o: Calculada = {}
    const usuario = trim(txt(g('Usuário')))
    /* data e hora */
    const dh = g('Data e hora')
    let DataHora: Esc = ''
    if (typeof dh === 'number') DataHora = dh
    else {
      const t = trim(txt(dh))
      const dia = +t.substr(0, 2), mes = +t.substr(3, 2), ano = +t.substr(6, 4)
      if (/^\d+$/.test(t.substr(6, 4)) && /^\d+$/.test(t.substr(3, 2)) && /^\d+$/.test(t.substr(0, 2))) {
        const s0 = serialDe(ano, mes, dia)
        if (s0 !== null) {
          const hh = t.substr(11, 2), mm = t.substr(14, 2), ss = t.substr(17, 2)
          let hora = 0
          if (/^\d+$/.test(hh) && /^\d+$/.test(mm)) hora = (+hh * 3600 + +mm * 60 + (/^\d+$/.test(ss) ? +ss : 0)) / 86400
          DataHora = s0 + hora
        }
      }
    }
    o['DataHora'] = DataHora
    /* cliente, campanha, site */
    const cliente = trim(txt(g('Operação'))); o['Cliente'] = cliente
    const camps = txt(g('Campanhas vinculadas'))
    const camp1 = trim(camps.split(';')[0]); o['Campanha_1'] = camp1
    const toks = camp1.split(' '); const sigla = trim(toks[toks.length - 1] ?? '').slice(-60); o['Sigla_Site'] = camp1 === '' ? '' : sigla
    /* hierarquia */
    let hl = 0, hs = 0
    if (usuario !== '') {
      if (H['Matrícula'].c !== 0) { const n = parseNum(usuario); hl = n !== null ? achaC(n) || achaC(usuario) : achaC(usuario) }
      if (hl === 0 && H['Matrícula'].s !== 0) { const n = parseNum(usuario); hs = n !== null ? achaS(n) || achaS(usuario) : achaS(usuario) }
    }
    o['H_Linha'] = hl || ''; o['H_Staff'] = hs || ''
    const fonte = hl ? 'Colaboradores' : hs ? 'STAFF' : ''
    o['H_Fonte'] = fonte
    // SUBSTITUTE(" "&v&" ", " - ", "") seguido de TRIM
    const qs = (k: string) => {
      const bruto = hl ? (H[k].c === 0 ? null : txt(quadros.colab[hl - 1]?.[H[k].c - 1] ?? null)) : hs ? (H[k].s === 0 ? null : txt(quadros.staff[hs - 1]?.[H[k].s - 1] ?? null)) : null
      return bruto === null ? '' : trim((' ' + bruto + ' ').split(' - ').join(''))
    }
    o['Q_Nome'] = qs('Nome'); o['Q_Site'] = qs('Site'); o['Q_Sup'] = qs('Supervisor'); o['Q_Coord'] = qs('Coordenador'); o['Q_Ger'] = qs('Gerente')
    const sup = qs('Superintendente'), dir = qs('Diretoria')
    o['Superintendente'] = fonte === '' ? '(sem hierarquia)' : sup === '' ? '(não informado no quadro)' : sup
    o['Diretoria'] = fonte === '' ? '(sem hierarquia)' : dir === '' ? '(não informado no quadro)' : dir
    o['Nome_Completo'] = o['Q_Nome'] !== '' ? o['Q_Nome'] : txt(g('Nome'))
    const siteIdx = achaSite(sigla)
    o['NomeSite'] = o['Q_Site'] !== '' ? o['Q_Site'] : siteIdx ? saida(cad.sites[siteIdx - 1].site) : sigla === '' ? 'Não identificado' : 'Sigla ' + o['Sigla_Site'] + ' (sem cadastro)'
    o['Origem_Site'] = o['Q_Site'] !== '' ? 'Quadro (hierarquia)' : siteIdx ? 'Sigla da campanha' : 'Não identificado'
    o['Supervisor'] = o['Q_Sup'] !== '' ? o['Q_Sup'] : fonte === '' ? '(sem hierarquia)' : '(não informado no quadro)'
    o['Coordenador'] = o['Q_Coord'] !== '' ? o['Q_Coord'] : fonte === '' ? '(sem hierarquia)' : '(não informado no quadro)'
    o['Gerente'] = o['Q_Ger'] !== '' ? o['Q_Ger'] : fonte === '' ? '(sem hierarquia)' : '(não informado no quadro)'
    const ukey = minus(txt(g('Usuário')))
    o['Sem_Hier_Linha'] = fonte !== '' ? '' : !vistoUser.has(ukey) ? 5 + i : ''
    vistoUser.add(ukey)
    /* nota / tipo */
    const cs = g('C-SAT')
    const csl = typeof cs === 'string' ? cs.toLowerCase() : ''
    o['CSAT'] = csl === 'p' ? 'Promotor' : csl === 'd' ? 'Detrator' : csl === 'n' ? 'Neutro' : ''
    o['QTD'] = 1
    const av = g('Avaliação CSAT')
    o['Avaliação'] = vazio(av) ? '' : 'Nota ' + txt(av)
    /* empresa / diretor */
    const ic = achaCamp(camp1), icl = achaCli(cliente)
    o['EMP'] = ic ? saida(cad.campanhas[ic - 1].empresa) : icl ? saida(cad.clientes[icl - 1].empresa) : 'Não mapeado'
    o['Diretor'] = ic ? saida(cad.campanhas[ic - 1].diretor) : icl ? saida(cad.clientes[icl - 1].diretor) : 'Não mapeado'
    /* categoria por palavra-chave */
    const coment = txt(g('Comentário'))
    let catAuto: Esc, termo: Esc
    if (trim(coment) === '') { catAuto = 'Sem comentário'; termo = '' }
    else {
      const r = cad.regras.find((x) => !vazio(x.palavra) && procura(txt(x.palavra), coment))
      catAuto = r ? saida(r.categoria) : 'Comentário genérico / sem detalhe'
      termo = r ? saida(r.palavra) : '(nenhuma regra)'
    }
    o['Categoria_Auto'] = catAuto; o['Termo_Acionado'] = termo
    const man = b.cat_manual ?? ''
    o['Categoria_Manual'] = b.cat_manual ?? null
    o['Categoria'] = trim(man) !== '' ? man : catAuto
    const it = achaCat(o['Categoria'])
    const tipo = it ? saida(cad.categorias[it - 1].tipo) : 'Categoria inexistente'
    o['Tipo_Comentario'] = tipo
    o['Origem_Classificacao'] = trim(man) !== '' ? 'Manual (revisada)' : 'Automática (regra)'
    /* chave e duplicados */
    const cod = trim(txt(g('Código')))
    const chave = cod !== '' ? 'C' + cod : txt(g('Usuário')) + '|' + (typeof DataHora === 'number' ? numTexto(Math.round(DataHora * 86400)) : '')
    o['Chave'] = chave
    const oc = contaChave(chave)
    o['Ocorrencia'] = oc
    const bruta: Esc = typeof av === 'number' ? av : (() => { const n = parseNum(trim(txt(av))); return n === null ? '' : n })()
    o['Nota_Bruta'] = bruta
    const nota: Esc = typeof bruta === 'number' && bruta >= 1 && bruta <= 5 && bruta === Math.floor(bruta) ? bruta : ''
    o['Nota_Num'] = nota
    const status = typeof DataHora !== 'number' ? 'Inválido: sem data' : nota === '' ? 'Inválido: nota fora de 1–5' : oc > 1 ? 'Duplicado (ignorado)' : 'Válido'
    o['Status_Registro'] = status
    const valido = status === 'Válido' ? 1 : 0
    o['Valido'] = valido
    /* datas */
    const data: Esc = typeof DataHora === 'number' ? Math.floor(DataHora) : ''
    o['Data'] = data
    if (data === '') { o['Semana_Inicio'] = ''; o['Semana_Label'] = ''; o['Mes_Inicio'] = ''; o['Mes_Label'] = '' }
    else {
      const d = dataDe(data as number); const wd2 = d.wd === 0 ? 7 : d.wd
      const si = (data as number) - wd2 + 1; o['Semana_Inicio'] = si
      const ds = dataDe(si); o['Semana_Label'] = 'Sem ' + p2(ds.d) + '/' + p2(ds.m) + '/' + String(ds.y).slice(-2)
      const mi = serialDe(d.y, d.m, 1)!; o['Mes_Inicio'] = mi
      o['Mes_Label'] = NOMES_MES[d.m - 1] + '/' + String(d.y).slice(-2)
    }
    /* sentimento */
    const sent = valido === 0 ? '' : (nota as number) >= 4 ? 'Positiva' : nota === 3 ? 'Neutra' : 'Negativa'
    o['Sentimento'] = sent
    o['Positiva'] = sent === 'Positiva' ? 1 : 0; o['Neutra'] = sent === 'Neutra' ? 1 : 0; o['Negativa'] = sent === 'Negativa' ? 1 : 0
    const rec = tipo === 'Reclamação', sug = tipo === 'Sugestão', elo = tipo === 'Elogio'
    o['Leitura_Nota_Comentario'] = valido === 0 ? '' : sent === 'Positiva' ? (rec || sug ? 'Positiva com ressalva' : 'Positiva sem ressalva')
      : sent === 'Neutra' ? (rec || sug ? 'Neutra com ressalva' : elo ? 'Neutra com elogio' : 'Neutra sem detalhe')
      : rec || sug ? 'Negativa explicada' : elo ? 'Divergente (nota negativa com elogio)' : 'Negativa sem detalhe'
    const ck = txt(g('Usuário')) + '|' + coment.trim().replace(/ {2,}/g, ' ').toLowerCase().slice(0, 200)
    o['Coment_Chave'] = ck
    const repet = contaComent(ck)
    o['Comentario_Repetido'] = trim(coment) === '' ? 'Não' : repet > 1 ? 'Sim' : 'Não'
    const m = minus(trim(txt(g('Módulo'))))
    o['Perfil'] = m === 'executive' ? 'Executiva (gestores)' : m === 'performance' ? 'Performance (operadores)' : m === '' ? '(sem módulo)' : proper(txt(g('Módulo')))
    out.push(o)
  })
  /* Comentário repetido (mesmo usuário e mesmo texto): fica visível a resposta MAIS RECENTE; as anteriores é que são marcadas como repetidas.
     (Diverge da planilha original, que marcava a mais nova como repetida.) */
  const ultimo = new Map<string, number>()
  out.forEach((o, i) => {
    if (txt(o['Comentario_Repetido']) === '' || trim(txt(o['Coment_Chave']).split('|').slice(1).join('|')) === '') return
    const k = txt(o['Coment_Chave']).toLowerCase(), j = ultimo.get(k)
    const dh = (r: Calculada) => (typeof r['DataHora'] === 'number' ? (r['DataHora'] as number) : -1)
    if (j === undefined || dh(o) >= dh(out[j])) ultimo.set(k, i)
  })
  out.forEach((o, i) => {
    if (trim(txt(o['Coment_Chave']).split('|').slice(1).join('|')) === '') { o['Comentario_Repetido'] = 'Não'; return }
    o['Comentario_Repetido'] = ultimo.get(txt(o['Coment_Chave']).toLowerCase()) === i ? 'Não' : 'Sim'
  })
  return out
}

/** Colunas calculadas que este módulo reproduz (as de filtro/lista do painel ficam para a tela nova). */
export const COLUNAS_CALCULADAS = ['DataHora', 'Cliente', 'Campanha_1', 'Sigla_Site', 'H_Linha', 'H_Staff', 'H_Fonte', 'Q_Nome', 'Q_Site', 'Q_Sup', 'Q_Coord', 'Q_Ger', 'Superintendente', 'Diretoria', 'Nome_Completo', 'NomeSite', 'Origem_Site', 'Supervisor', 'Coordenador', 'Gerente', 'Sem_Hier_Linha', 'CSAT', 'QTD', 'Avaliação', 'EMP', 'Categoria_Auto', 'Termo_Acionado', 'Categoria', 'Tipo_Comentario', 'Origem_Classificacao', 'Chave', 'Ocorrencia', 'Nota_Bruta', 'Nota_Num', 'Status_Registro', 'Valido', 'Data', 'Semana_Inicio', 'Semana_Label', 'Mes_Inicio', 'Mes_Label', 'Sentimento', 'Positiva', 'Neutra', 'Negativa', 'Leitura_Nota_Comentario', 'Coment_Chave', 'Comentario_Repetido', 'Perfil', 'Diretor']
