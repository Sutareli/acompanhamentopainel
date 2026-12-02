import { supabase } from '../lib/supabase'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { canAdmin, fmtDateTime } from '../lib/rules'
import { Msg } from '../components/ui'
import type { Modelo, Pasta } from '../csat/motor/pasta'
import type { Esc } from '../csat/motor/valores'
import type { ModeloUI } from '../csat/ui/Folha'
import Folha from '../csat/ui/Folha'
import { conferir, Conferencia, lerCadastros } from '../csat/nativo/conferir'
import { calcularBase } from '../csat/nativo/base'
import { FILTROS_VAZIOS, Filtros, PARAMETROS_PADRAO } from '../csat/nativo/painel'
import ComentariosNova from '../csat/ui/ComentariosNova'
import EvolucaoNova from '../csat/ui/EvolucaoNova'
import AnaliseNova from '../csat/ui/AnaliseNova'
import PainelNovo from '../csat/ui/PainelNovo'
import { carregarDados, Dados, gravarAjuste, gravarRevisao, montarPasta, podeEditar } from '../csat/dados'

/** C-SAT Rocco — a planilha Rocco_CSAT_Dashboard dentro do painel: mesmas abas, mesmo layout e as mesmas fórmulas (executadas aqui).
 *  Os filtros valem só para quem está olhando; a base é atualizada em Importar bases. */
const ABAS = ['Painel novo', 'Análise nova', 'Evolução nova', 'Comentários novo', 'Base de Dados', 'Hierarquia', 'Regras', 'Dicionário']
/** telas antigas (motor de planilha): só para administradores, para comparação */
const ANTIGAS = ['Dashboard', 'Análise Detalhada', 'Evolução', 'Comentários']
const DE_PARA: Record<string, string> = { Dashboard: 'Painel novo', 'Análise Detalhada': 'Análise nova', 'Evolução': 'Evolução nova', 'Comentários': 'Comentários novo' }
const ROTULO: Record<string, string> = { 'Painel novo': 'Painel', 'Análise nova': 'Análise detalhada', 'Evolução nova': 'Evolução', 'Comentários novo': 'Comentários', 'Base de Dados': 'Base de dados', Dashboard: 'Painel (antigo)', 'Análise Detalhada': 'Análise detalhada (antiga)', 'Evolução': 'Evolução (antiga)', 'Comentários': 'Comentários (antigos)' }
/** Colunas do menu lateral da planilha (substituído pelas abas no topo). */
const MENU_LATERAL: Record<string, number> = { Dashboard: 3, 'Análise Detalhada': 1, 'Evolução': 1, 'Comentários': 1, Hierarquia: 1, Regras: 1, 'Dicionário': 1 }
const COL_CAT_MANUAL = 45, COL_OBS = 49, LINHA0 = 5

export default function CsatRocco({ onNavigate }: { onNavigate: (p: string) => void }) {
  const { profile } = useAuth()
  const admin = canAdmin(profile?.perfil)
  const [modelo, setModelo] = useState<(Modelo & ModeloUI) | null>(null)
  const [dados, setDados] = useState<Dados | null>(null)
  const pasta = useRef<Pasta | null>(null)
  const [pronto, setPronto] = useState(false)
  const [calc, setCalc] = useState('Carregando a planilha…')
  const [err, setErr] = useState(''); const [aviso, setAviso] = useState('')
  const [aba, setAba] = useState('Painel novo')
  const [zoom, setZoom] = useState<'ajustar' | number>('ajustar')
  const [versao, setVersao] = useState(0)
  const [apres, setApres] = useState(false)
  const [conf, setConf] = useState<Conferencia | null>(null)
  const [filtrosNovos, setFiltrosNovos] = useState<Filtros>(FILTROS_VAZIOS)
  /** Carteiras cadastradas no Cockpit (analista → clientes), para o filtro "Analista" do painel */
  const [carteiras, setCarteiras] = useState<{ analista: string; clientes: string[] }[]>([])
  useEffect(() => {
    ;(async () => {
      const [c, p] = await Promise.all([supabase.from('analista_clientes').select('cliente,analista_id'), supabase.from('profiles').select('id,nome')])
      if (c.error || p.error) return
      const nomes = new Map<string, string>(((p.data || []) as { id: string; nome: string }[]).map((x) => [x.id, x.nome] as [string, string]))
      const por = new Map<string, string[]>()
      for (const r of (c.data || []) as { cliente: string; analista_id: string }[]) { const n = nomes.get(r.analista_id); if (n) por.set(n, [...(por.get(n) || []), r.cliente]) }
      setCarteiras([...por].map(([analista, clientes]) => ({ analista, clientes })).sort((a, b) => a.analista.localeCompare(b.analista, 'pt-BR')))
    })()
  }, [])
  const nativo = useMemo(() => {
    if (!pronto || !dados || !modelo) return null
    try {
      const calc = calcularBase(dados.base.map((b) => ({ id: b.id, linha: b.linha, cat_manual: b.cat_manual })), { colab: dados.quadros['Quadro Colaboradores'] ?? [], staff: dados.quadros['Quadro STAFF'] ?? [] }, lerCadastros(dados.ajustes, modelo))
      const R = (r: number) => { const a = dados.ajustes.find((x) => x.folha === 'Regras' && x.celula === r + ',3'); return typeof a?.valor === 'number' ? a.valor : null }
      const cad = lerCadastros(dados.ajustes, modelo), categorias = cad.categorias, termos = cad.termos ?? []
      return { calc, categorias, termos, params: { meta: R(25) ?? PARAMETROS_PADRAO.meta, minSemana: R(27) ?? PARAMETROS_PADRAO.minSemana, z: R(30) ?? PARAMETROS_PADRAO.z, minAmostra: R(26) ?? PARAMETROS_PADRAO.minAmostra, minSemTend: R(28) ?? PARAMETROS_PADRAO.minSemTend, limTend: R(29) ?? PARAMETROS_PADRAO.limTend } }
    } catch (e) { console.warn('Painel novo', e); return null }
  }, [pronto, dados, modelo])
  const [barra, setBarra] = useState(true)
  const palco = useRef<HTMLDivElement>(null)
  const timer = useRef<number>()

  const carregar = useCallback(async () => {
    setPronto(false); setErr(''); setCalc('Carregando a planilha…')
    try {
      const [m, d] = await Promise.all([import('../csat/modelo.json').then((x) => x.default as unknown as Modelo & ModeloUI), carregarDados()])
      setModelo(m); setDados(d); setCalc('Calculando as fórmulas…')
      await new Promise((r) => setTimeout(r, 30))
      pasta.current = montarPasta(m, d)
      setPronto(true); setCalc(''); setVersao((v) => v + 1)
    } catch (e) {
      const msg = (e as Error).message
      setErr(/csat_(base|quadros|ajustes)/.test(msg) ? 'O módulo ainda não foi instalado no banco: execute a migração supabase/041_csat_rocco_planilha.sql no SQL Editor do Supabase.' : msg)
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const recalcular = (f: () => void, msg = 'Recalculando…') => { setCalc(msg); setTimeout(() => { f(); setVersao((v) => v + 1); setCalc('') }, 20) }
  const linhaBase = (r: number) => dados?.base[r - LINHA0]

  function onEntrada(sheet: string, r: number, c: number, v: Esc) {
    const P = pasta.current; if (!P) return
    if (sheet === 'Base de Dados' && c === COL_CAT_MANUAL) {
      const b = linhaBase(r); if (!b || !admin) return
      gravarRevisao(b.id, 'cat_manual', v === null ? null : String(v)).catch((e) => setAviso('Não gravou a revisão: ' + e.message))
      b.cat_manual = v === null ? null : String(v)
      return recalcular(() => P.definir(sheet, r, c, v))
    }
    recalcular(() => P.definir(sheet, r, c, v))
  }
  function onEditar(r: number, c: number, texto: string) {
    const P = pasta.current; if (!P || !admin) return
    const t = texto.trim()
    const v: Esc = t === '' ? null : /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : texto
    if (aba === 'Base de Dados' && c === COL_OBS) {
      const b = linhaBase(r); if (!b) return
      gravarRevisao(b.id, 'obs_revisao', texto || null).catch((e) => setAviso('Não gravou: ' + e.message)); b.obs_revisao = texto || null
    } else gravarAjuste(aba, r, c, v, profile?.id).catch((e) => setAviso('Não gravou o ajuste: ' + e.message))
    recalcular(() => P.definir(aba, r, c, v))
  }
  const editavel = (r: number, c: number) => admin && (podeEditar(aba, r, c) || (aba === 'Base de Dados' && c === COL_OBS && r >= LINHA0 && r < LINHA0 + (dados?.base.length ?? 0)))

  // ---------- modo apresentação ----------
  const idx = Math.max(0, ABAS.indexOf(DE_PARA[aba] ?? aba))
  const irPara = (d: number) => setAba(ABAS[(idx + d + ABAS.length) % ABAS.length])
  async function apresentar() { setApres(true); setTimeout(() => { palco.current?.requestFullscreen?.().catch(() => { /* sem tela cheia: segue em sobreposição */ }) }, 30) }
  function sair() { setApres(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }
  useEffect(() => {
    if (!apres) return
    const fs = () => { if (!document.fullscreenElement) setApres(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'ArrowRight' || e.key === 'PageDown') irPara(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') irPara(-1); else if (e.key === 'Escape') sair() }
    const mexeu = () => { setBarra(true); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setBarra(false), 2500) }
    document.addEventListener('fullscreenchange', fs); window.addEventListener('keydown', tecla); window.addEventListener('mousemove', mexeu); mexeu()
    return () => { document.removeEventListener('fullscreenchange', fs); window.removeEventListener('keydown', tecla); window.removeEventListener('mousemove', mexeu); window.clearTimeout(timer.current) }
  })   // eslint-disable-line react-hooks/exhaustive-deps

  const conteudo = (emApresentacao: boolean) => (
    <div className={ABAS.slice(0, 4).includes(aba) ? 'h-full overflow-auto' : 'h-full'}>
      {aba === 'Painel novo' ? (nativo && dados ? <PainelNovo base={dados.base} calc={nativo.calc} params={nativo.params} categorias={nativo.categorias} filtros={filtrosNovos} onFiltros={setFiltrosNovos} carteiras={carteiras} /> : <p className="p-4 text-sm text-slate-500">Não foi possível montar o painel novo.</p>) : aba === 'Comentários novo' ? (nativo && dados ? <ComentariosNova base={dados.base} calc={nativo.calc} categorias={nativo.categorias} filtros={filtrosNovos} /> : <p className="p-4 text-sm text-slate-500">Não foi possível montar os comentários novos.</p>) : aba === 'Evolução nova' ? (nativo && dados ? <EvolucaoNova base={dados.base} calc={nativo.calc} params={nativo.params} categorias={nativo.categorias} filtros={filtrosNovos} /> : <p className="p-4 text-sm text-slate-500">Não foi possível montar a evolução nova.</p>) : aba === 'Análise nova' ? (nativo && dados ? <AnaliseNova base={dados.base} calc={nativo.calc} params={nativo.params} categorias={nativo.categorias} termos={nativo.termos} filtros={filtrosNovos} /> : <p className="p-4 text-sm text-slate-500">Não foi possível montar a análise nova.</p>) : folha(emApresentacao)}
    </div>
  )
  const folha = (emApresentacao: boolean) => modelo && pasta.current && (
    <Folha key={aba + (emApresentacao ? '-a' : '')} modelo={modelo} nome={aba} pasta={pasta.current} versao={versao}
      zoom={emApresentacao ? 'ajustar' : zoom === 'ajustar' ? (aba === 'Dashboard' ? 'ajustar' : 1) : zoom} larguraAjuste={aba === 'Dashboard' ? 2240 : undefined}
      onNav={(a) => setAba(DE_PARA[a] ?? a)} onEntrada={onEntrada} editavel={emApresentacao ? undefined : editavel} onEditar={onEditar}
      imagem={(n) => `/csat/${n}`}
      linhasDados={aba === 'Base de Dados' ? dados?.base.length ?? 0 : undefined} congelar={aba === 'Base de Dados' ? [4, 5] : undefined}
      ocultarColunas={MENU_LATERAL[aba] ?? 0} />
  )
  const ZOOMS = [0.5, 0.75, 0.85, 1, 1.15, 1.25, 1.5]
  const zAtual = zoom === 'ajustar' ? null : zoom
  const passoZoom = (d: number) => { const base = zAtual ?? 1; const i = ZOOMS.findIndex((z) => z >= base - 1e-9); setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 3 : i) + d))]) }
  const btn = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition'
  const btnClaro = btn + ' border border-violet-200 bg-white text-[#3A1C71] shadow-sm hover:border-violet-300 hover:bg-violet-50'
  const btnForte = btn + ' bg-[#6A2FC9] text-white shadow-sm shadow-violet-300/50 hover:bg-[#5B25B2]'

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 3.5rem)' }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="sr-only">C-SAT Rocco</h1>
          <p className="text-sm text-slate-600">Pesquisa de satisfação da ferramenta Rocco{dados?.carga ? ` · base atualizada em ${fmtDateTime(dados.carga.em)}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-violet-200 bg-white text-xs font-semibold text-[#3A1C71] shadow-sm" role="group" aria-label="Zoom">
            <button className="px-2.5 py-1.5 hover:bg-violet-50" onClick={() => passoZoom(-1)} aria-label="Diminuir zoom">−</button>
            <button className={'border-x border-violet-100 px-2.5 py-1.5 hover:bg-violet-50 ' + (zoom === 'ajustar' ? 'bg-violet-50' : '')} onClick={() => setZoom('ajustar')} title="Tamanho padrão de cada aba">{zAtual ? Math.round(zAtual * 100) + '%' : 'Ajustar'}</button>
            <button className="px-2.5 py-1.5 hover:bg-violet-50" onClick={() => passoZoom(1)} aria-label="Aumentar zoom">+</button>
          </div>
          <button className={btnClaro} onClick={carregar} title="Busca a base de novo">↻ Recarregar</button>
          {admin && <button className={btnClaro} onClick={() => onNavigate('importar')}>⇪ Atualizar base</button>}
          {admin && <button className={btnClaro} disabled={!pronto} title="Compara o cálculo novo (sem planilha) com o atual, linha a linha" onClick={() => { try { setConf(conferir(modelo!, pasta.current!, dados!)) } catch (e) { setAviso('Conferência falhou: ' + (e as Error).message) } }}>✓ Conferir cálculo novo</button>}
          <button className={btnForte} disabled={!pronto} onClick={apresentar}>▶ Apresentar</button>
        </div>
      </div>
      {pronto && (
        <div className="mb-3 flex gap-1 overflow-x-auto rounded-xl bg-violet-50/70 p-1" role="tablist">
          {ABAS.map((a) => (
            <button key={a} role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={'whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ' + (aba === a ? 'bg-white text-[#3A1C71] shadow-sm ring-1 ring-violet-200' : 'text-slate-500 hover:bg-white/70 hover:text-[#3A1C71]')}>{ROTULO[a] ?? a}</button>
          ))}
          {admin && <span className="mx-1 self-center text-[10px] text-slate-400">comparação:</span>}
          {admin && ANTIGAS.map((a) => (
            <button key={a} role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={'whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ' + (aba === a ? 'bg-white text-[#3A1C71] shadow-sm ring-1 ring-violet-200' : 'text-slate-400 hover:bg-white/70 hover:text-[#3A1C71]')}>{ROTULO[a] ?? a}</button>
          ))}
        </div>
      )}
      {conf && (
        <div className="mb-3 rounded-xl border border-violet-200 bg-white p-3 text-xs text-slate-700">
          <div className="flex items-center justify-between gap-2">
            <b className={conf.total === 0 ? 'text-emerald-700' : 'text-amber-700'}>{conf.total === 0 ? `Base: idêntica ao atual (${conf.linhas} linhas × ${conf.colunas} colunas).` : `Base: ${conf.total} diferença(s) em ${Object.keys(conf.divergentes).length} coluna(s).`}{conf.painel ? (conf.painel.total === 0 ? ` Painel (cartões, gráficos, Pareto e comparativo): idêntico em ${conf.painel.celulas} valores.` : ` Painel: ${conf.painel.total} diferença(s) em ${conf.painel.celulas} valores.`) : ''}{conf.comentarios ? (conf.comentarios.total === 0 ? ` Comentários: idênticos em ${conf.comentarios.celulas} valores.` : ` Comentários: ${conf.comentarios.total} diferença(s) em ${conf.comentarios.celulas} valores.`) : ''}{conf.evolucao ? (conf.evolucao.total === 0 ? ` Evolução: idêntica em ${conf.evolucao.celulas} valores.` : ` Evolução: ${conf.evolucao.total} diferença(s) em ${conf.evolucao.celulas} valores.`) : ''}{conf.analise ? (conf.analise.total === 0 ? ` Análise detalhada: idêntica em ${conf.analise.celulas} valores.` : ` Análise detalhada: ${conf.analise.total} diferença(s) em ${conf.analise.celulas} valores.`) : ''}</b>
            <button className="underline" onClick={() => setConf(null)}>fechar</button>
          </div>
          {conf.painel && conf.painel.total > 0 && <ul className="mt-1 max-h-40 overflow-auto font-mono text-[11px]">{conf.painel.amostras.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {conf.comentarios && conf.comentarios.total > 0 && <ul className="mt-1 max-h-40 overflow-auto font-mono text-[11px]">{conf.comentarios.amostras.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {conf.evolucao && conf.evolucao.total > 0 && <ul className="mt-1 max-h-40 overflow-auto font-mono text-[11px]">{conf.evolucao.amostras.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {conf.analise && conf.analise.total > 0 && <ul className="mt-1 max-h-40 overflow-auto font-mono text-[11px]">{conf.analise.amostras.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {conf.total > 0 && (
            <>
              <p className="mt-1">{Object.entries(conf.divergentes).map(([k, n]) => `${k}: ${n}`).join(' · ')}</p>
              <ul className="mt-1 max-h-40 overflow-auto font-mono text-[11px]">{conf.amostras.map((a, i) => <li key={i}>{a.coluna} · linha {a.linha}: novo = «{String(a.nativo ?? '')}» · atual = «{String(a.planilha ?? '')}»</li>)}</ul>
            </>
          )}
        </div>
      )}
      {err && <Msg kind="erro">{err}</Msg>}
      {aviso && <Msg kind="aviso">{aviso}</Msg>}
      {!err && !pronto && <div className="flex flex-1 items-center justify-center gap-3 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-300 border-t-[#6A2FC9]" />{calc}</div>}
      {!err && pronto && dados && !dados.base.length && <Msg kind="aviso">A base ainda está vazia. {admin ? 'Em Importar bases → C-SAT Rocco, carregue a planilha Rocco_CSAT_Dashboard.xlsx (primeira carga) ou uma exportação do Rocco.' : 'O Analista Sr carrega a base em Importar bases.'}</Msg>}
      {!err && pronto && !apres && (
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-violet-100 bg-white shadow-sm">
          {conteudo(false)}
          {calc && <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-white/95 px-3 py-1.5 text-xs text-slate-600 shadow">{calc}</div>}
        </div>
      )}
      {apres && (
        <div ref={palco} className="fixed inset-0 z-[100] bg-[#FBFAFE]" style={{ cursor: barra ? 'default' : 'none' }}>
          {conteudo(true)}
          {calc && <div className="pointer-events-none absolute right-4 top-4 rounded-lg bg-white/95 px-3 py-1.5 text-xs text-slate-600 shadow">{calc}</div>}
          <div className={'absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-[#2B1260]/90 p-1.5 text-white shadow-xl backdrop-blur transition-opacity duration-300 ' + (barra ? 'opacity-100' : 'pointer-events-none opacity-0')}>
            <button className="rounded-xl px-3 py-2 text-sm hover:bg-white/15" onClick={() => irPara(-1)} aria-label="Aba anterior">◀</button>
            <span className="min-w-[150px] px-2 text-center text-sm font-semibold">{ROTULO[aba] ?? aba}<span className="ml-2 text-xs font-normal text-white/60">{idx + 1}/{ABAS.length}</span></span>
            <button className="rounded-xl px-3 py-2 text-sm hover:bg-white/15" onClick={() => irPara(1)} aria-label="Próxima aba">▶</button>
            <span className="mx-1 h-6 w-px bg-white/20" />
            <button className="rounded-xl px-3 py-2 text-xs font-semibold hover:bg-white/15" onClick={sair}>Sair (Esc)</button>
          </div>
        </div>
      )}
    </div>
  )
}
