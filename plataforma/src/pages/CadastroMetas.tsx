import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { canAdmin, fmtDateTime } from '../lib/rules'
import { lerXlsxComFormato } from '../lib/xlsx'
import { clienteDe, mapaPilares, pilarDaLinha, ehIsento, faltaMeta, fmtMes, fmtMeta, fmtPct1, gerarXlsx, Isento, LinhaMeta, LinhaResumo, linhasDaPlanilha, metaVazia, parseMeta, Resumo, resumir, ValorMeta } from '../lib/cadmetas'
import { confirmar } from '../components/Confirm'
import { btnG, btnP, btnSm, Card, Empty, inp, Kpi, Modal, Msg } from '../components/ui'

type Aba = 'resumo' | 'base' | 'isentos' | 'historico'
interface Imp { arquivo: string | null; linhas: number; criado_por: string | null; criado_em: string }
interface Hist { id: number; campanha: string | null; kpi: string | null; produto: string | null; de: ValorMeta; para: ValorMeta & { excluida?: boolean; replicada?: boolean; criada?: boolean }; usuario: string | null; em: string }
interface Replica { linhas: number; indicadores: number; divergentes: number }
const POR_PAGINA = 100
const VERDE = '#059669'

/** Carrega a base inteira em blocos de 1.000 (limite por consulta do banco). */
async function carregarBase(): Promise<LinhaMeta[]> {
  const out: LinhaMeta[] = []
  for (let de = 0; ; de += 1000) {
    const r = await supabase.from('cadmetas_base').select('id,linha,campanha,kpi,meta_num,meta_txt,meta_fmt,mes,periodo,produto,tipo,atualizado_em,atualizado_por').order('linha').order('id').range(de, de + 999)
    if (r.error) throw new Error(r.error.message)
    out.push(...((r.data || []) as LinhaMeta[]))
    if (!r.data || r.data.length < 1000) break
  }
  return out
}

/** Cadastro de metas: base campanha × KPI, resumo automático por pilar e cliente, edição por filtro, nova base e download. */
export default function CadastroMetas() {
  const { profile } = useAuth()
  const admin = !!profile && (canAdmin(profile.perfil) || !!profile.edita_metas || !!profile.so_metas)   // espelha pode_cadmetas() no banco: subir base, replicar, excluir
  const pode = admin || profile?.perfil === 'analista'   // espelha pode_cadmetas_editar(): alterar metas e criar indicadores
  const [novo, setNovo] = useState(false)
  const [linhas, setLinhas] = useState<LinhaMeta[] | null>(null)
  const [imp, setImp] = useState<Imp | null>(null)
  const [isentos, setIsentos] = useState<Isento[]>([])   // indicadores sem meta nativa (contam como informados)
  const [nomes, setNomes] = useState<Record<string, string>>({})
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('')
  const [aba, setAba] = useState<Aba>('resumo')
  const [fl, setFl] = useState({ pilar: '', cliente: '', kpi: '', q: '', semMeta: false })
  const [pagina, setPagina] = useState(0)
  const [envio, setEnvio] = useState<{ arquivo: string; linhas: LinhaMeta[]; aba: string; avisos: string[]; resumo: Resumo } | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [replicarAoSubir, setReplicarAoSubir] = useState(true)
  const arq = useRef<HTMLInputElement>(null)
  // ---------- modo apresentação (tela cheia, sem menu lateral) ----------
  const palco = useRef<HTMLDivElement>(null)
  const [apres, setApres] = useState(false); const [barra, setBarra] = useState(true); const timer = useRef<number>()
  const ABAS_ORDEM: Aba[] = ['resumo', 'base', 'isentos', 'historico']
  const irPara = (d: number) => setAba((a) => ABAS_ORDEM[(ABAS_ORDEM.indexOf(a) + d + ABAS_ORDEM.length) % ABAS_ORDEM.length])
  function apresentar() { setApres(true); setTimeout(() => { /* página inteira: as janelas de confirmação continuam visíveis */ document.documentElement.requestFullscreen?.().catch(() => { /* sem tela cheia: segue em sobreposição */ }) }, 30) }
  function sair() { setApres(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }
  useEffect(() => {
    if (!apres) return
    document.body.classList.add('em-apresentacao')
    const digitando = () => { const t = document.activeElement?.tagName; return t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' }
    const fs = () => { if (!document.fullscreenElement) setApres(false) }
    const tecla = (e: KeyboardEvent) => { if (digitando()) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') irPara(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') irPara(-1); else if (e.key === 'Escape') sair() }
    const mexeu = () => { setBarra(true); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setBarra(false), 2500) }
    document.addEventListener('fullscreenchange', fs); window.addEventListener('keydown', tecla); window.addEventListener('mousemove', mexeu); mexeu()
    return () => { document.body.classList.remove('em-apresentacao'); document.removeEventListener('fullscreenchange', fs); window.removeEventListener('keydown', tecla); window.removeEventListener('mousemove', mexeu); window.clearTimeout(timer.current) }
  }, [apres])   // eslint-disable-line react-hooks/exhaustive-deps

  const recarregar = useCallback(async () => {
    try {
      setErr('')
      const [b, i, p, z] = await Promise.all([
        carregarBase(),
        supabase.from('cadmetas_importacoes').select('arquivo,linhas,criado_por,criado_em').order('criado_em', { ascending: false }).limit(1),
        supabase.from('profiles').select('id,nome'),
        supabase.from('cadmetas_isentos').select('id,kpi,produto').order('kpi'),
      ])
      setIsentos((z.data || []) as Isento[])
      setLinhas(b); setImp(((i.data || [])[0] as Imp) || null)
      setNomes(Object.fromEntries(((p.data || []) as { id: string; nome: string }[]).map((x) => [x.id, x.nome])))
    } catch (e) { setErr((e as Error).message); setLinhas((l) => l ?? []) }
  }, [])
  useEffect(() => { recarregar() }, [recarregar])
  useEffect(() => {   // quem divide a gestão vê as mudanças do outro ao voltar para a aba
    const f = () => document.visibilityState === 'visible' && recarregar()
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f)
  }, [recarregar])

  const resumo = useMemo(() => resumir(linhas || [], isentos), [linhas, isentos])
  const ultimaEdicao = useMemo(() => (linhas || []).reduce<LinhaMeta | null>((a, l) => (!a || (l.atualizado_em || '') > (a.atualizado_em || '') ? l : a), null), [linhas])

  function baixar() {
    if (!linhas?.length) return
    const blob = gerarXlsx(linhas, resumo)
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
    a.download = `Metas_rocco_${new Date().toLocaleDateString('en-CA')}.xlsx`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  async function escolherArquivo(f: File) {
    setErr(''); setMsg(''); setOcupado('Lendo a planilha…')
    try {
      const abas = await lerXlsxComFormato(await f.arrayBuffer())
      const r = linhasDaPlanilha(abas)
      if (!r.linhas.length) throw new Error('A aba "' + r.aba + '" não tem linhas de meta.')
      const semTipo = r.linhas.filter((l) => l.kpi && !(l.tipo || '').trim())
      if (semTipo.length) {
        const mapa = mapaPilares(r.linhas), orf = semTipo.filter((l) => pilarDaLinha(l, mapa) === '—')
        const prods = [...new Set(semTipo.map((l) => clienteDe(l.produto)))].slice(0, 6).join(', ')
        r.avisos.push(`${semTipo.length.toLocaleString('pt-BR')} linhas vieram com a coluna Tipo vazia (${prods}). ` + (orf.length ? `${orf.length.toLocaleString('pt-BR')} delas não têm outro registro do mesmo produto com Tipo e vão aparecer no pilar "—"; as demais usam o pilar das outras linhas do mesmo produto.` : 'O pilar delas foi deduzido pelas outras linhas do mesmo produto.'))
      }
      setEnvio({ arquivo: f.name, linhas: r.linhas, aba: r.aba, avisos: r.avisos, resumo: resumir(r.linhas, isentos) })
    } catch (e) { setErr((e as Error).message) } finally { setOcupado(''); if (arq.current) arq.current.value = '' }
  }
  async function substituir() {
    if (!envio) return
    setOcupado('Enviando a nova base…'); setErr('')
    const p_linhas = envio.linhas.map(({ id: _i, atualizado_em: _a, atualizado_por: _p, ...l }) => l)
    const r = await supabase.rpc('cadmetas_substituir', { p_arquivo: envio.arquivo, p_linhas })
    setOcupado('')
    if (r.error) return setErr(r.error.message)
    let extra = ''
    if (replicarAoSubir) {
      const x = await supabase.rpc('cadmetas_replicar', { p_simular: false })
      if (x.error) extra = ` Não consegui replicar as metas: ${x.error.message}`
      else { const v = x.data as Replica; extra = v.linhas ? ` ${v.linhas.toLocaleString('pt-BR')} linhas sem meta receberam a meta de outra campanha.` : '' }
    }
    setEnvio(null); setMsg(`Base atualizada: ${(r.data as number).toLocaleString('pt-BR')} linhas de “${envio.arquivo}”.${extra}`); recarregar()
  }

  /** Grava a meta (uma linha ou várias). */
  async function definir(ids: number[], v: ValorMeta): Promise<string | null> {
    const r = await supabase.rpc('cadmetas_definir', { p_ids: ids, p_num: v.num, p_txt: v.txt, p_fmt: v.fmt })
    if (r.error) return r.error.message
    setLinhas((ls) => (ls || []).map((l) => (l.id !== undefined && ids.includes(l.id) ? { ...l, meta_num: v.num, meta_txt: v.txt, meta_fmt: v.fmt, atualizado_em: new Date().toISOString(), atualizado_por: profile?.id } : l)))
    return null
  }

  /** Cria linhas novas (campanha × indicador) já com a meta. */
  async function criar(novas: Omit<LinhaMeta, 'linha'>[]): Promise<{ criadas: number; ignoradas: number } | string> {
    const r = await supabase.rpc('cadmetas_criar', { p_linhas: novas })
    if (r.error) return r.error.message
    await recarregar()
    return r.data as { criadas: number; ignoradas: number }
  }

  /** Exclui linhas da base (registra no histórico). */
  async function excluir(ids: number[]): Promise<string | null> {
    const r = await supabase.rpc('cadmetas_excluir', { p_ids: ids })
    if (r.error) return r.error.message
    setLinhas((ls) => (ls || []).filter((l) => l.id === undefined || !ids.includes(l.id)))
    return null
  }

  /** Replica a meta para campanhas sem meta (mesmo produto, indicador e cliente; só quando as metas de origem são iguais). */
  async function replicar() {
    setErr(''); setMsg(''); setOcupado('Verificando metas para replicar…')
    const sim = await supabase.rpc('cadmetas_replicar', { p_simular: true })
    setOcupado('')
    if (sim.error) return setErr(sim.error.message)
    const v = sim.data as Replica
    if (!v.linhas) return setMsg(v.divergentes ? `Nada a replicar automaticamente: ${v.divergentes.toLocaleString('pt-BR')} linhas sem meta têm metas diferentes entre as outras campanhas e precisam ser definidas à mão.` : 'Nada a replicar: não há linha sem meta com outra campanha do mesmo indicador.')
    const ok = await confirmar({ titulo: 'Replicar metas?', mensagem: <><b>{v.linhas.toLocaleString('pt-BR')} linhas</b> sem meta ({v.indicadores} indicador{v.indicadores > 1 ? 'es' : ''}) vão receber a meta de outra campanha do <b>mesmo produto e mesmo indicador</b>.{v.divergentes ? <> Outras {v.divergentes.toLocaleString('pt-BR')} ficam em branco porque as campanhas de origem têm metas diferentes.</> : null} Tudo fica registrado no Histórico.</>, confirmar: `Replicar em ${v.linhas.toLocaleString('pt-BR')} linhas` })
    if (!ok) return
    setOcupado('Replicando metas…')
    const x = await supabase.rpc('cadmetas_replicar', { p_simular: false })
    setOcupado('')
    if (x.error) return setErr(x.error.message)
    setMsg(`${(x.data as Replica).linhas.toLocaleString('pt-BR')} linhas receberam a meta de outra campanha.`); recarregar()
  }

  const abrirCliente = (c: LinhaResumo) => { setFl({ pilar: c.pilar, cliente: c.cliente, kpi: '', q: '', semMeta: c.informadas < c.indicadores }); setPagina(0); setAba('base') }

  if (!linhas) return <p className="py-10 text-center text-slate-500">Carregando o cadastro de metas…</p>
  /** Abas + conteúdo (o mesmo na página e na apresentação). */
  const corpo = () => (<>
        <div className="inline-flex rounded-lg border border-[#e4e7ee] bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)]" role="tablist" aria-label="Seções do cadastro de metas">
          {([['resumo', 'Resumo'], ['base', 'Base de metas'], ['isentos', `Sem meta nativa${isentos.length ? ` (${isentos.length})` : ''}`], ['historico', 'Histórico']] as [Aba, string][]).map(([k, t]) => (
            <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
              className={'botao rounded-md px-4 py-1.5 text-sm ' + (aba === k ? 'bg-navy font-medium text-white shadow-sm' : 'text-slate-600 hover:text-ink')}>{t}</button>
          ))}
        </div>

        {aba === 'resumo' && <ResumoView resumo={resumo} onCliente={abrirCliente} />}
        {aba === 'base' && <BaseView linhas={linhas} isentos={isentos} fl={fl} setFl={(f) => { setFl(f); setPagina(0) }} pagina={pagina} setPagina={setPagina} pode={pode} admin={admin} definir={definir} excluir={excluir} />}
        {aba === 'isentos' && <IsentosView linhas={linhas} isentos={isentos} pode={admin} uid={profile?.id || ''} onMudou={recarregar} />}
        {aba === 'historico' && <HistoricoView nomes={nomes} />}
  </>)
  const vazio = !linhas.length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Cadastro de metas</h1>
          <p className="text-sm">
            {imp ? <>Base de <b className="font-medium text-ink">{imp.arquivo || 'planilha'}</b> enviada em {fmtDateTime(imp.criado_em)}{imp.criado_por && nomes[imp.criado_por] ? ` por ${nomes[imp.criado_por]}` : ''} · {linhas.length.toLocaleString('pt-BR')} linhas</> : 'Nenhuma base enviada ainda.'}
            {ultimaEdicao?.atualizado_em && imp && ultimaEdicao.atualizado_em > imp.criado_em && <> · última alteração {fmtDateTime(ultimaEdicao.atualizado_em)}{ultimaEdicao.atualizado_por && nomes[ultimaEdicao.atualizado_por] ? ` (${nomes[ultimaEdicao.atualizado_por]})` : ''}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btnG} onClick={apresentar} disabled={vazio} title="Tela cheia, sem o menu lateral (Esc para sair)">
            <svg aria-hidden width="15" height="15" viewBox="0 0 16 16"><path d="M5.5 4.2v7.6L12 8 5.5 4.2Z" fill="currentColor" /></svg>
            Apresentar
          </button>
          <button className={btnG} onClick={baixar} disabled={vazio}>
            <svg aria-hidden width="15" height="15" viewBox="0 0 16 16"><path d="M8 2v8m0 0L5 7m3 3 3-3M3 12.5h10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Baixar base (.xlsx)
          </button>
          {admin && !vazio && <button className={btnG} onClick={replicar} disabled={!!ocupado} title="Preenche linhas sem meta com a meta de outra campanha do mesmo produto e mesmo indicador">
            <svg aria-hidden width="15" height="15" viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
            Replicar metas
          </button>}
          {pode && !vazio && <button className={btnP} onClick={() => setNovo(true)} disabled={!!ocupado} title="Cria um indicador novo e já define a meta dele para os clientes e campanhas escolhidos">+ Novo indicador</button>}
          {admin && <button className={btnP} onClick={() => arq.current?.click()} disabled={!!ocupado}>
            <svg aria-hidden width="15" height="15" viewBox="0 0 16 16"><path d="M8 11V3m0 0L5 6m3-3 3 3M3 12.5h10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Subir nova base
          </button>}
          <input ref={arq} type="file" accept=".xlsx" hidden onChange={(e) => e.target.files?.[0] && escolherArquivo(e.target.files[0])} />
        </div>
      </div>

      {err && <Msg kind="erro">{err}</Msg>}
      {msg && <Msg kind="ok">{msg}</Msg>}
      {ocupado && <Msg kind="aviso">{ocupado}</Msg>}

      {novo && linhas && <NovoIndicador linhas={linhas} criar={criar} onClose={() => setNovo(false)} onFeito={(t) => { setNovo(false); setMsg(t) }} />}
      {vazio ? (
        <Card><Empty>{admin ? 'Nenhuma base de metas ainda. Use “Subir nova base” e escolha a planilha (.xlsx) com a aba “base”.' : 'Nenhuma base de metas foi enviada ainda.'}</Empty></Card>
      ) : !apres && corpo()}

      {apres && (
        <div ref={palco} className="fixed inset-0 z-[45] overflow-auto bg-[#f5f6f9] px-10 py-8" style={{ cursor: barra ? 'default' : 'none' }}>
          <div className="mx-auto max-w-[1800px] space-y-5 pb-20">
            <div className="flex items-end justify-between gap-4">
              <div><h1 className="text-[1.75rem] font-semibold tracking-tight text-ink">Cadastro de metas</h1>
                <p className="text-sm text-slate-500">{imp?.arquivo || 'Base de metas'} · {linhas.length.toLocaleString('pt-BR')} linhas · {fmtPct1(resumo.total.pct)} das metas informadas</p></div>
            </div>
            {corpo()}
          </div>
          <div className={'fixed bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-[#171a30]/92 p-1.5 text-white shadow-xl backdrop-blur transition-opacity duration-300 ' + (barra ? 'opacity-100' : 'pointer-events-none opacity-0')}>
            <button className="botao rounded-xl px-3 py-2 text-sm hover:bg-white/15" onClick={() => irPara(-1)} aria-label="Aba anterior">◀</button>
            <span className="min-w-[170px] px-2 text-center text-sm font-semibold">{{ resumo: 'Resumo', base: 'Base de metas', isentos: 'Sem meta nativa', historico: 'Histórico' }[aba]}<span className="ml-2 text-xs font-normal text-white/60">{ABAS_ORDEM.indexOf(aba) + 1}/{ABAS_ORDEM.length}</span></span>
            <button className="botao rounded-xl px-3 py-2 text-sm hover:bg-white/15" onClick={() => irPara(1)} aria-label="Próxima aba">▶</button>
            <span className="mx-1 h-6 w-px bg-white/20" />
            <button className="botao rounded-xl px-3 py-2 text-xs font-semibold hover:bg-white/15" onClick={sair}>Sair (Esc)</button>
          </div>
        </div>
      )}

      {envio && (
        <Modal title="Subir nova base de metas" onClose={() => !ocupado && setEnvio(null)} wide>
          <div className="space-y-4 text-sm">
            <p>Arquivo <b>{envio.arquivo}</b> · aba <b>{envio.aba}</b> · <b>{envio.linhas.length.toLocaleString('pt-BR')}</b> linhas.</p>
            {envio.avisos.map((a) => <Msg key={a} kind="aviso">{a}</Msg>)}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label="Indicadores" value={envio.resumo.total.indicadores} />
              <Kpi label="Metas informadas" value={envio.resumo.total.informadas} color={VERDE} />
              <Kpi label="% informadas" value={fmtPct1(envio.resumo.total.pct)} color="#4f46b5" />
              <Kpi label="Clientes" value={envio.resumo.clientes.length} />
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-[#e4e7ee] bg-[#fafbfc] px-3 py-2.5">
              <input type="checkbox" className="mt-0.5" checked={replicarAoSubir} onChange={(e) => setReplicarAoSubir(e.target.checked)} />
              <span><b className="font-medium text-ink">Replicar metas para campanhas sem meta</b><span className="block text-xs text-slate-500">Usa a meta de outra campanha do mesmo produto, mesmo indicador e mesmo cliente no nome da campanha, só quando todas têm a mesma meta.</span></span>
            </label>
            <Msg kind="aviso">A base atual ({linhas.length.toLocaleString('pt-BR')} linhas) será <b>substituída inteira</b> por esta planilha, incluindo metas ajustadas aqui na tela. Se quiser guardar a atual, baixe antes.</Msg>
            <div className="flex flex-wrap justify-end gap-2">
              {!vazio && <button className={btnG} onClick={baixar} disabled={!!ocupado}>Baixar a base atual antes</button>}
              <button className={btnG} onClick={() => setEnvio(null)} disabled={!!ocupado}>Cancelar</button>
              <button className={btnP} onClick={substituir} disabled={!!ocupado}>{ocupado ? 'Enviando…' : 'Substituir a base'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

/* ---------------- Resumo (réplica da tabela da planilha) ---------------- */
type FiltroResumo = 'todos' | 'completos' | 'pendentes'
function ResumoView({ resumo, onCliente }: { resumo: Resumo; onCliente: (c: LinhaResumo) => void }) {
  const faltam = resumo.total.indicadores - resumo.total.informadas
  const [filtro, setFiltro] = useState<FiltroResumo>('todos')
  const completos = resumo.clientes.filter((c) => c.informadas >= c.indicadores)
  const pendentes = resumo.clientes.filter((c) => c.informadas < c.indicadores)
  const clientes = filtro === 'completos' ? completos : filtro === 'pendentes' ? pendentes : resumo.clientes
  const soma = (cs: LinhaResumo[]): LinhaResumo => { const n = cs.reduce((a, c) => a + c.indicadores, 0), i = cs.reduce((a, c) => a + c.informadas, 0); return { pilar: 'TOTAL', cliente: '', indicadores: n, informadas: i, pct: n ? i / n : 0 } }
  // cards clicáveis: filtram a tabela de clientes (clicar de novo no card ativo volta para todos)
  const cartao = (k: FiltroResumo, filho: ReactNode, dica: string) => (
    <button type="button" onClick={() => setFiltro(filtro === k && k !== 'todos' ? 'todos' : k)} aria-pressed={filtro === k} title={dica}
      className={'botao block rounded-xl text-left ' + (filtro === k && k !== 'todos' ? 'ring-2 ring-turq ring-offset-2 ring-offset-[#f5f6f9]' : '')}>{filho}</button>
  )
  const rotulo = filtro === 'completos' ? `Com todas as metas informadas (${completos.length})` : filtro === 'pendentes' ? `Com metas faltando (${pendentes.length})` : ''
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cartao('todos', <Kpi label="% metas informadas" value={fmtPct1(resumo.total.pct)} pct={resumo.total.pct * 100} color="#4f46b5" />, 'Mostrar todos os clientes')}
        {cartao('todos', <Kpi label="Indicadores" value={resumo.total.indicadores.toLocaleString('pt-BR')} sub={`${resumo.clientes.length} clientes · ver todos`} />, 'Mostrar todos os clientes')}
        {cartao('completos', <Kpi label="Metas informadas" value={resumo.total.informadas.toLocaleString('pt-BR')} color={VERDE} sub={`${completos.length} clientes com 100% · filtrar`} />, 'Mostrar só os clientes com todas as metas informadas')}
        {cartao('pendentes', <Kpi label="Sem meta" value={faltam.toLocaleString('pt-BR')} color={faltam ? '#dc2626' : VERDE} sub={faltam ? `${pendentes.length} clientes com pendência · filtrar` : 'tudo informado'} />, 'Mostrar só os clientes com metas faltando')}
      </div>
      <Card className="!p-0 overflow-hidden">
        <TabelaResumo titulo="Por pilar" linhas={resumo.pilares} total={resumo.total} comCliente={false} />
      </Card>
      <Card className="!p-0 overflow-hidden">
        <TabelaResumo titulo="Por cliente" sub="Clique num cliente para abrir os indicadores dele na base." filtroTexto={rotulo} onLimpar={() => setFiltro('todos')} linhas={clientes} total={filtro === 'todos' ? resumo.total : soma(clientes)} comCliente onLinha={onCliente} />
      </Card>
      <p className="text-xs text-slate-500">Regra do cálculo: cada indicador (KPI) conta uma vez por cliente. A meta conta como informada quando <b>pelo menos uma</b> campanha daquele indicador tem meta; vazio ou traço (—) contam como sem meta. Indicadores cadastrados em “Sem meta nativa” contam como informados.</p>
    </div>
  )
}

function TabelaResumo({ titulo, sub, filtroTexto, onLimpar, linhas, total, comCliente, onLinha }: { titulo: string; sub?: string; filtroTexto?: string; onLimpar?: () => void; linhas: LinhaResumo[]; total: LinhaResumo; comCliente: boolean; onLinha?: (l: LinhaResumo) => void }) {
  const th = 'px-4 py-2.5 font-semibold'
  // ordenação: 1º clique = menor → maior, 2º = maior → menor, 3º = volta à ordem original (pilar e cliente)
  type Col = 'pilar' | 'cliente' | 'indicadores' | 'informadas' | 'pct'
  const [ord, setOrd] = useState<{ col: Col; dir: 1 | -1 } | null>(null)
  const clicar = (col: Col) => setOrd((o) => (!o || o.col !== col ? { col, dir: 1 } : o.dir === 1 ? { col, dir: -1 } : null))
  const vis = useMemo(() => {
    if (!ord) return linhas
    return [...linhas].sort((a, b) => {
      const x = a[ord.col], y = b[ord.col]
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR')
      return (c || a.cliente.localeCompare(b.cliente, 'pt-BR')) * ord.dir
    })
  }, [linhas, ord])
  const Cab = ({ col, children, className = '' }: { col: Col; children: ReactNode; className?: string }) => {
    const ativo = ord?.col === col
    return (
      <th className={th + ' ' + className} aria-sort={ativo ? (ord!.dir === 1 ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={() => clicar(col)} title={!ativo ? 'Ordenar do menor para o maior' : ord!.dir === 1 ? 'Ordenar do maior para o menor' : 'Voltar à ordem original'}
          className={'inline-flex items-center gap-1 uppercase tracking-[0.05em] hover:text-ink ' + (ativo ? 'text-turq' : '')}>
          {children}
          <svg aria-hidden width="9" height="11" viewBox="0 0 9 11" className={ativo ? '' : 'opacity-35'}>
            <path d="M4.5 1 8 4.5H1Z" fill="currentColor" opacity={ativo && ord!.dir === -1 ? 0.3 : 1} />
            <path d="M4.5 10 1 6.5h7Z" fill="currentColor" opacity={ativo && ord!.dir === 1 ? 0.3 : 1} />
          </svg>
        </button>
      </th>
    )
  }
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-3 pt-4">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">{titulo}{filtroTexto && <><span className="rounded-full bg-turq/10 px-2.5 py-0.5 text-xs font-medium text-turq">{filtroTexto}</span><button className="text-xs font-medium text-slate-500 hover:text-ink hover:underline" onClick={onLimpar}>Mostrar todos</button></>}</h2>
        {sub && <span className="text-xs text-slate-500">{sub}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <thead><tr className="border-y border-[#e9ebf1]">
            <Cab col="pilar" className="w-24">Pilar</Cab>{comCliente && <Cab col="cliente">Cliente</Cab>}
            <Cab col="indicadores">Quantidade de indicadores</Cab><Cab col="informadas">Metas informadas</Cab><Cab col="pct" className="w-56">% Metas informadas</Cab>
          </tr></thead>
          <tbody>
            {!linhas.length && <tr><td colSpan={comCliente ? 5 : 4} className="px-4 py-8 text-center text-slate-500">Nenhum cliente neste filtro.</td></tr>}
            {vis.map((l, i) => {
              const cheio = l.pct >= 0.99995, nova = !ord && i > 0 && vis[i - 1].pilar !== l.pilar
              return (
                <tr key={l.pilar + l.cliente} onClick={onLinha ? () => onLinha(l) : undefined} tabIndex={onLinha ? 0 : undefined}
                  onKeyDown={onLinha ? (e) => e.key === 'Enter' && onLinha(l) : undefined}
                  className={'border-b border-[#f0f1f5] ' + (nova ? 'border-t-2 border-t-[#e4e7ee] ' : '') + (onLinha ? 'cursor-pointer focus:outline-none focus-visible:bg-[#f5f6fb]' : '')}
                  title={onLinha ? (l.informadas < l.indicadores ? `Ver os ${l.indicadores - l.informadas} indicadores sem meta de ${l.cliente}` : `Ver os indicadores de ${l.cliente}`) : undefined}>
                  <td className="px-4 py-2"><span className="inline-block rounded-md bg-[#f1f2f7] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-slate-600">{l.pilar}</span></td>
                  {comCliente && <td className="px-4 py-2 text-left font-medium text-ink">{l.cliente}</td>}
                  <td className="px-4 py-2 tabular-nums">{l.indicadores}</td>
                  <td className="px-4 py-2 tabular-nums">{l.informadas}</td>
                  <td className="px-4 py-2">
                    <div className="mx-auto flex max-w-[190px] items-center gap-2.5">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#eceef3]"><span className="barra-progresso block h-full w-full rounded-full" style={{ transform: `scaleX(${l.pct})`, background: cheio ? VERDE : l.pct >= 0.8 ? '#4f46b5' : '#d97706' }} /></span>
                      <span className={'w-14 text-right tabular-nums ' + (cheio ? 'font-semibold' : 'text-ink')} style={cheio ? { color: VERDE } : undefined}>{fmtPct1(l.pct)}</span>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr className="bg-[#1d2230] text-white">
            <td className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em]" colSpan={comCliente ? 2 : 1}>{filtroTexto ? 'Total do filtro' : 'Total'}</td>
            <td className="px-4 py-2.5 font-semibold tabular-nums">{total.indicadores}</td>
            <td className="px-4 py-2.5 font-semibold tabular-nums">{total.informadas}</td>
            <td className="px-4 py-2.5"><span className="mx-auto block max-w-[190px] text-right font-semibold tabular-nums">{fmtPct1(total.pct)}</span></td>
          </tr></tfoot>
        </table>
      </div>
    </div>
  )
}

/* ---------------- Base (tabela igual à planilha, com filtro e edição) ---------------- */
type Filtro = { pilar: string; cliente: string; kpi: string; q: string; semMeta: boolean }
function BaseView({ linhas, isentos, fl, setFl, pagina, setPagina, pode, admin, definir, excluir }: {
  linhas: LinhaMeta[]; isentos: Isento[]; fl: Filtro; setFl: (f: Filtro) => void; pagina: number; setPagina: (n: number) => void; pode: boolean; admin: boolean
  definir: (ids: number[], v: ValorMeta) => Promise<string | null>; excluir: (ids: number[]) => Promise<string | null>
}) {
  const mapa = useMemo(() => mapaPilares(linhas), [linhas])   // Tipo vazio → pilar das outras linhas do mesmo produto
  const pil = useCallback((l: LinhaMeta) => pilarDaLinha(l, mapa), [mapa])
  const pilares = useMemo(() => [...new Set<string>(linhas.map(pil))].sort(), [linhas, pil])
  const clientes = useMemo(() => [...new Set<string>(linhas.filter((l) => !fl.pilar || pil(l) === fl.pilar).map((l) => clienteDe(l.produto)))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [linhas, fl.pilar, pil])
  const base1 = useMemo(() => linhas.filter((l) => (!fl.pilar || pil(l) === fl.pilar) && (!fl.cliente || clienteDe(l.produto) === fl.cliente)), [linhas, fl.pilar, fl.cliente, pil])
  const kpis = useMemo(() => [...new Set<string>(base1.map((l) => l.kpi || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [base1])
  const q = fl.q.trim().toLowerCase()
  const lista = useMemo(() => base1.filter((l) => (!fl.kpi || l.kpi === fl.kpi) && (!q || (l.campanha || '').toLowerCase().includes(q) || (l.kpi || '').toLowerCase().includes(q)) && (!fl.semMeta || faltaMeta(l, isentos))), [base1, fl.kpi, q, fl.semMeta, isentos])
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA))
  const pag = Math.min(pagina, paginas - 1)
  const vis = lista.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA)
  const filtrado = !!(fl.pilar || fl.cliente || fl.kpi || q || fl.semMeta)
  const semMetaN = useMemo(() => lista.filter((l) => faltaMeta(l, isentos)).length, [lista, isentos])

  return (
    <div className="space-y-4">
      <Card className="!p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[160px_1fr_1fr_1.2fr_auto]">
          <select aria-label="Pilar" className={inp} value={fl.pilar} onChange={(e) => setFl({ ...fl, pilar: e.target.value, cliente: '', kpi: '' })}><option value="">Todos os pilares</option>{pilares.map((p) => <option key={p}>{p}</option>)}</select>
          <select aria-label="Cliente" className={inp} value={fl.cliente} onChange={(e) => setFl({ ...fl, cliente: e.target.value, kpi: '' })}><option value="">Todos os clientes</option>{clientes.map((c) => <option key={c}>{c}</option>)}</select>
          <select aria-label="Indicador" className={inp} value={fl.kpi} onChange={(e) => setFl({ ...fl, kpi: e.target.value })}><option value="">Todos os indicadores</option>{kpis.map((k) => <option key={k}>{k}</option>)}</select>
          <input aria-label="Pesquisar" className={inp} placeholder="Pesquisar campanha ou indicador…" value={fl.q} onChange={(e) => setFl({ ...fl, q: e.target.value })} />
          <label className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-[#d9dce5] bg-white px-3 text-sm text-slate-700">
            <input type="checkbox" checked={fl.semMeta} onChange={(e) => setFl({ ...fl, semMeta: e.target.checked })} /> Só sem meta
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span><b className="font-semibold text-ink tabular-nums">{lista.length.toLocaleString('pt-BR')}</b> linhas{filtrado ? ' no filtro' : ''} · <span className={semMetaN ? 'text-amber-700' : ''}>{semMetaN.toLocaleString('pt-BR')} sem meta</span></span>
          {filtrado && <button className="font-medium text-turq hover:underline" onClick={() => setFl({ pilar: '', cliente: '', kpi: '', q: '', semMeta: false })}>Limpar filtros</button>}
        </div>
        {pode && lista.length > 0 && <EmLote lista={lista} filtrado={filtrado} definir={definir} excluir={admin ? excluir : undefined} />}
      </Card>

      <Card className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-sm">
            <thead><tr className="border-b border-[#e9ebf1]">
              {['Campanha WFM', 'KPI', 'Meta', 'Mês', 'Período específico', 'Produto', 'Tipo'].map((h, i) => <th key={h} className={'px-3 py-2.5 font-semibold ' + (i < 2 ? 'text-left' : '')}>{h}</th>)}
              {admin && <th className="w-10 px-2 py-2.5"><span className="sr-only">Excluir</span></th>}
            </tr></thead>
            <tbody>
              {vis.map((l) => (
                <tr key={l.id} className="border-b border-[#f0f1f5]">
                  <td className="max-w-[340px] px-3 py-2 text-left text-[13px] text-slate-700"><span className="line-clamp-2" title={l.campanha || ''}>{l.campanha || '—'}</span></td>
                  <td className="px-3 py-2 text-left text-[13px] font-medium text-ink">{l.kpi || '—'}</td>
                  <td className="w-[170px] px-3 py-1.5"><CelulaMeta l={l} isento={ehIsento(l, isentos)} pode={pode} definir={definir} /></td>
                  <td className="px-3 py-2 text-[13px] text-slate-600">{fmtMes(l.mes)}</td>
                  <td className="px-3 py-2 text-[13px] text-slate-600">{l.periodo || ''}</td>
                  <td className="px-3 py-2 text-[13px] text-slate-600">{l.produto}</td>
                  <td className="px-3 py-2"><span className="rounded-md bg-[#f1f2f7] px-2 py-0.5 text-[11px] font-semibold text-slate-600">{l.tipo}</span></td>
                  {admin && <td className="px-2 py-2"><BotaoExcluir l={l} excluir={excluir} /></td>}
                </tr>
              ))}
              {!vis.length && <tr><td colSpan={admin ? 8 : 7} className="px-3 py-10 text-center text-slate-500">Nenhuma linha neste filtro.</td></tr>}
            </tbody>
          </table>
        </div>
        {paginas > 1 && (
          <div className="flex items-center justify-between border-t border-[#eef0f4] px-4 py-2.5 text-xs text-slate-500">
            <span>Linhas {(pag * POR_PAGINA + 1).toLocaleString('pt-BR')}–{Math.min(lista.length, (pag + 1) * POR_PAGINA).toLocaleString('pt-BR')} de {lista.length.toLocaleString('pt-BR')}</span>
            <span className="flex items-center gap-1.5">
              <button className={btnG + ' ' + btnSm} disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</button>
              <span className="px-1 tabular-nums">{pag + 1} / {paginas}</span>
              <button className={btnG + ' ' + btnSm} disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Próxima</button>
            </span>
          </div>
        )}
      </Card>
    </div>
  )
}

/** Mesma meta para todas as linhas do filtro (ex.: o mesmo KPI em todas as campanhas de um cliente). */
function EmLote({ lista, filtrado, definir, excluir }: { lista: LinhaMeta[]; filtrado: boolean; definir: (ids: number[], v: ValorMeta) => Promise<string | null>; excluir?: (ids: number[]) => Promise<string | null> }) {
  const [txt, setTxt] = useState(''); const [busy, setBusy] = useState(false); const [res, setRes] = useState<{ ok: boolean; t: string } | null>(null)
  const fmtComum = useMemo(() => { const c = new Map<string, number>(); lista.forEach((l) => l.meta_fmt && c.set(l.meta_fmt, (c.get(l.meta_fmt) || 0) + 1)); return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null }, [lista])
  const v = parseMeta(txt, fmtComum); const prev = fmtMeta(v)
  async function aplicar() {
    const ids = lista.map((l) => l.id!).filter((x) => x !== undefined)
    const ok = await confirmar({ titulo: 'Alterar várias metas?', mensagem: <>A meta de <b>{ids.length.toLocaleString('pt-BR')} linhas</b>{filtrado ? ' (as do filtro atual)' : ' (a base inteira!)'} vai ficar <b>{prev || 'sem meta'}</b>. A mudança fica registrada no Histórico.</>, confirmar: `Aplicar a ${ids.length.toLocaleString('pt-BR')} linhas`, perigo: !filtrado })
    if (!ok) return
    setBusy(true); setRes(null)
    const e = await definir(ids, v)
    setBusy(false); setRes(e ? { ok: false, t: e } : { ok: true, t: `Meta aplicada a ${ids.length.toLocaleString('pt-BR')} linhas.` }); if (!e) setTxt('')
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eef0f4] pt-3 text-sm">
      <span className="text-[13px] font-medium text-slate-600">Alterar a meta de {filtrado ? 'todas as linhas do filtro' : 'todas as linhas'}:</span>
      <input className={inp + ' !w-56'} placeholder="ex.: 85% · 00:04:30 · 650" value={txt} onChange={(e) => { setTxt(e.target.value); setRes(null) }} onKeyDown={(e) => e.key === 'Enter' && txt.trim() && aplicar()} aria-label="Nova meta para as linhas filtradas" />
      {txt.trim() && <span className="text-xs text-slate-500">vai ficar <b className="text-ink">{prev || 'sem meta'}</b></span>}
      <button className={btnP + ' ' + btnSm} disabled={busy || !txt.trim()} onClick={aplicar}>{busy ? 'Aplicando…' : `Aplicar a ${lista.length.toLocaleString('pt-BR')} linhas`}</button>
      {res && <span className={'text-xs font-medium ' + (res.ok ? 'text-emerald-700' : 'text-red-600')}>{res.t}</span>}
      {filtrado && excluir && <button className={btnG + ' ' + btnSm + ' ml-auto !border-red-200 !text-red-600 hover:!bg-red-50'} disabled={busy} onClick={excluirFiltro}>Excluir as {lista.length.toLocaleString('pt-BR')} linhas do filtro</button>}
    </div>
  )
  async function excluirFiltro() {
    const ids = lista.map((l) => l.id!).filter((x) => x !== undefined)
    const kpis = new Set(lista.map((l) => l.kpi)).size, cls = new Set(lista.map((l) => l.produto)).size
    const ok = await confirmar({ titulo: 'Excluir indicadores?', mensagem: <>Excluir <b>{ids.length.toLocaleString('pt-BR')} linhas</b> da base ({kpis} indicador{kpis > 1 ? 'es' : ''}, {cls} cliente{cls > 1 ? 's' : ''})? Elas saem do resumo e do download. A exclusão fica registrada no Histórico, mas para trazer de volta é preciso subir a base de novo.</>, confirmar: `Excluir ${ids.length.toLocaleString('pt-BR')} linhas`, perigo: true })
    if (!ok) return
    setBusy(true); setRes(null)
    const e = await excluir!(ids)
    setBusy(false); setRes(e ? { ok: false, t: e } : { ok: true, t: `${ids.length.toLocaleString('pt-BR')} linhas excluídas.` })
  }
}

/** Lixeira da linha: exclui só esta campanha × indicador. */
function BotaoExcluir({ l, excluir }: { l: LinhaMeta; excluir: (ids: number[]) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false)
  async function ir() {
    if (!(await confirmar({ titulo: 'Excluir esta linha?', mensagem: <>Excluir o indicador <b>{l.kpi || '—'}</b> da campanha <b>{l.campanha || '—'}</b>? Ele sai do resumo e do download.</>, confirmar: 'Excluir', perigo: true }))) return
    setBusy(true); const e = await excluir([l.id!]); setBusy(false)
    if (e) alert(e)
  }
  return (
    <button className="botao flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={ir} disabled={busy} title="Excluir esta linha" aria-label={`Excluir ${l.kpi} de ${l.campanha}`}>
      <svg aria-hidden width="14" height="14" viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  )
}

/** Célula da meta: clique para editar; Enter salva, Esc cancela. Mostra como vai ficar antes de salvar. */
function CelulaMeta({ l, isento, pode, definir }: { l: LinhaMeta; isento: boolean; pode: boolean; definir: (ids: number[], v: ValorMeta) => Promise<string | null> }) {
  const [ed, setEd] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [erro, setErro] = useState('')
  const atual = fmtMeta(l), vaz = metaVazia(l)
  if (ed === null) {
    const conteudo = vaz && isento ? <span className="rounded-md bg-[#f1f2f7] px-1.5 py-0.5 text-[11px] font-medium text-slate-500" title="Indicador sem meta nativa: conta como informado">sem meta nativa</span>
      : vaz ? <span className="text-[12px] font-medium text-amber-700">{atual === '' ? 'sem meta' : atual + ' · sem meta'}</span> : <span className="font-medium tabular-nums text-ink">{atual}</span>
    return pode
      ? <button className="botao group flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1 hover:bg-[#f3f4f9]" onClick={() => { setEd(vaz ? '' : atual); setErro('') }} title="Clique para alterar a meta">
          {conteudo}<svg aria-hidden width="11" height="11" viewBox="0 0 16 16" className="text-slate-300 opacity-0 transition-opacity group-hover:opacity-100"><path d="M11.5 2.5l2 2L6 12H4v-2l7.5-7.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
        </button>
      : conteudo
  }
  const v = parseMeta(ed, l.meta_fmt)
  async function salvar() {
    if (fmtMeta(v) === atual && v.num === l.meta_num && v.txt === l.meta_txt) { setEd(null); return }
    setBusy(true); const e = await definir([l.id!], v); setBusy(false)
    if (e) setErro(e); else setEd(null)
  }
  return (
    <div className="text-left">
      <input autoFocus className={inp + ' !px-2 !py-1 text-center'} value={ed} disabled={busy} aria-label={`Meta de ${l.kpi}`}
        onChange={(e) => { setEd(e.target.value); setErro('') }} onBlur={() => !busy && salvar()}
        onKeyDown={(e) => { if (e.key === 'Enter') salvar(); if (e.key === 'Escape') setEd(null) }} />
      <div className={'mt-0.5 text-center text-[10.5px] ' + (erro ? 'text-red-600' : 'text-slate-500')}>{erro || (busy ? 'salvando…' : <>fica <b className="text-ink">{fmtMeta(v) || 'sem meta'}</b> · Enter salva</>)}</div>
    </div>
  )
}

/* ---------------- Histórico ---------------- */
function HistoricoView({ nomes }: { nomes: Record<string, string> }) {
  const [h, setH] = useState<Hist[] | null>(null); const [imps, setImps] = useState<Imp[]>([])
  useEffect(() => {
    Promise.all([
      supabase.from('cadmetas_historico').select('id,campanha,kpi,produto,de,para,usuario,em').order('em', { ascending: false }).limit(300),
      supabase.from('cadmetas_importacoes').select('arquivo,linhas,criado_por,criado_em').order('criado_em', { ascending: false }).limit(20),
    ]).then(([a, b]) => { setH((a.data || []) as Hist[]); setImps((b.data || []) as Imp[]) })
  }, [])
  if (!h) return <p className="py-6 text-center text-slate-500">Carregando histórico…</p>
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <Card className="!p-0 overflow-hidden">
        <div className="px-5 pb-3 pt-4"><h2 className="text-sm font-semibold text-ink">Metas alteradas</h2><p className="text-xs text-slate-500">As 300 alterações e exclusões mais recentes, feitas aqui na tela.</p></div>
        {!h.length ? <div className="px-5 pb-5"><Empty>Nenhuma meta alterada pela tela ainda.</Empty></div> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-y border-[#e9ebf1]"><th className="px-3 py-2.5 font-semibold">Quando</th><th className="px-3 py-2.5 font-semibold">Quem</th><th className="px-3 py-2.5 text-left font-semibold">Indicador</th><th className="px-3 py-2.5 font-semibold">De</th><th className="px-3 py-2.5 font-semibold">Para</th></tr></thead>
            <tbody>{h.map((x) => (
              <tr key={x.id} className="border-b border-[#f0f1f5]">
                <td className="whitespace-nowrap px-3 py-2 text-[12.5px] text-slate-600">{fmtDateTime(x.em)}</td>
                <td className="px-3 py-2 text-[12.5px]">{(x.usuario && nomes[x.usuario]) || '—'}</td>
                <td className="px-3 py-2 text-left text-[12.5px]"><b className="font-medium text-ink">{x.kpi}</b><span className="block max-w-[320px] truncate text-slate-500" title={x.campanha || ''}>{clienteDe(x.produto)} · {x.campanha}</span></td>
                <td className="px-3 py-2 text-[12.5px] text-slate-500 line-through decoration-slate-300">{fmtMeta(x.de) || 'sem meta'}</td>
                <td className="px-3 py-2 text-[12.5px] font-semibold text-ink">{x.para?.excluida ? <span className="text-red-600">linha excluída</span> : <>{fmtMeta(x.para) || 'sem meta'}{x.para?.criada && <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">indicador criado</span>}{x.para?.replicada && <span className="ml-1.5 rounded bg-[#f1f2f7] px-1.5 py-0.5 text-[10px] font-medium text-slate-500" title="Meta copiada de outra campanha do mesmo indicador">replicada</span>}</>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
      <Card>
        <h2 className="text-sm font-semibold text-ink">Bases enviadas</h2>
        <ul className="mt-3 space-y-2.5 text-[12.5px]">
          {imps.map((i, k) => (
            <li key={k} className="border-l-2 border-[#e4e7ee] pl-3">
              <b className="block truncate font-medium text-ink" title={i.arquivo || ''}>{i.arquivo || 'planilha'}</b>
              <span className="text-slate-500">{fmtDateTime(i.criado_em)} · {i.linhas.toLocaleString('pt-BR')} linhas{i.criado_por && nomes[i.criado_por] ? ` · ${nomes[i.criado_por]}` : ''}</span>
            </li>
          ))}
          {!imps.length && <li className="text-slate-500">Nenhuma ainda.</li>}
        </ul>
      </Card>
    </div>
  )
}

/* ---------------- Indicadores sem meta nativa ---------------- */
function IsentosView({ linhas, isentos, pode, uid, onMudou }: { linhas: LinhaMeta[]; isentos: Isento[]; pode: boolean; uid: string; onMudou: () => void }) {
  const kpis = useMemo(() => [...new Set<string>(linhas.map((l) => (l.kpi || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [linhas])
  const produtos = useMemo(() => [...new Set<string>(linhas.map((l) => (l.produto || '').trim()).filter(Boolean))].sort((a, b) => clienteDe(a).localeCompare(clienteDe(b), 'pt-BR')), [linhas])
  const [kpi, setKpi] = useState(''); const [produto, setProduto] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const afetadas = (i: Isento) => linhas.filter((l) => ehIsento(l, [i])).length
  const semMeta = (i: Isento) => linhas.filter((l) => ehIsento(l, [i]) && metaVazia(l)).length
  async function adicionar() {
    const k = kpi.trim(); if (!k) return setErr('Escolha o indicador.')
    setBusy(true); setErr('')
    const r = await supabase.from('cadmetas_isentos').insert({ kpi: k, produto: produto || null, criado_por: uid })
    setBusy(false)
    if (r.error) return setErr(/duplicate|unique/i.test(r.error.message) ? 'Esse indicador já está cadastrado para essa abrangência.' : r.error.message)
    setKpi(''); setProduto(''); onMudou()
  }
  async function remover(i: Isento) {
    if (!(await confirmar({ titulo: 'Remover da lista?', mensagem: <>“{i.kpi}” ({i.produto ? clienteDe(i.produto) : 'todos os clientes'}) volta a precisar de meta e, se estiver sem, passa a contar como pendente.</>, confirmar: 'Remover' }))) return
    const r = await supabase.from('cadmetas_isentos').delete().eq('id', i.id!)
    if (r.error) setErr(r.error.message); else onMudou()
  }
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-sm font-semibold text-ink">Indicadores sem meta nativa</h2>
        <p className="mt-1 text-[13px] text-slate-600">Indicadores que não têm meta por natureza (ex.: volume de atendidas). Mesmo sem meta, eles <b className="font-semibold text-ink">contam como informados</b> no cálculo, para não derrubar o %. Na base, aparecem com a etiqueta “sem meta nativa”.</p>
        {pode && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <div className="sm:flex-[1.4]">
              <input list="cadmetas-kpis" className={inp} placeholder="Indicador (ex.: Atendidas)" value={kpi} onChange={(e) => { setKpi(e.target.value); setErr('') }} aria-label="Indicador" />
              <datalist id="cadmetas-kpis">{kpis.map((k) => <option key={k} value={k} />)}</datalist>
            </div>
            <select className={inp + ' sm:flex-1'} value={produto} onChange={(e) => setProduto(e.target.value)} aria-label="Vale para">
              <option value="">Todos os clientes</option>
              {produtos.map((p) => <option key={p} value={p}>Só {clienteDe(p)}</option>)}
            </select>
            <button className={btnP + ' shrink-0'} onClick={adicionar} disabled={busy || !kpi.trim()}>{busy ? 'Salvando…' : 'Adicionar'}</button>
          </div>
        )}
        {kpi.trim() && <p className="mt-2 text-xs text-slate-500">Vai valer para {linhas.filter((l) => ehIsento(l, [{ kpi, produto: produto || null }])).length.toLocaleString('pt-BR')} linhas da base atual.</p>}
        {err && <p className="mt-2 text-xs font-medium text-red-600">{err}</p>}
      </Card>
      <Card className="!p-0 overflow-hidden">
        {!isentos.length ? <div className="p-5"><Empty>Nenhum indicador cadastrado ainda.</Empty></div> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-[#e9ebf1]"><th className="px-4 py-2.5 text-left font-semibold">Indicador</th><th className="px-4 py-2.5 font-semibold">Vale para</th><th className="px-4 py-2.5 font-semibold">Linhas na base</th><th className="px-4 py-2.5 font-semibold">Sem meta (agora contam)</th>{pode && <th className="w-24 px-4 py-2.5" />}</tr></thead>
            <tbody>{isentos.map((i) => (
              <tr key={i.id} className="border-b border-[#f0f1f5]">
                <td className="px-4 py-2.5 text-left font-medium text-ink">{i.kpi}</td>
                <td className="px-4 py-2.5 text-[13px] text-slate-600">{i.produto ? clienteDe(i.produto) : 'Todos os clientes'}</td>
                <td className="px-4 py-2.5 tabular-nums">{afetadas(i).toLocaleString('pt-BR')}</td>
                <td className="px-4 py-2.5 tabular-nums">{semMeta(i).toLocaleString('pt-BR')}</td>
                {pode && <td className="px-4 py-2.5"><button className={btnG + ' ' + btnSm} onClick={() => remover(i)}>Remover</button></td>}
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </div>
  )
}

/** Cria um indicador novo e já distribui a meta para os clientes (produtos) e campanhas escolhidos. Mês e período seguem os das demais linhas de cada campanha. */
function NovoIndicador({ linhas, criar, onClose, onFeito }: { linhas: LinhaMeta[]; criar: (n: Omit<LinhaMeta, 'linha'>[]) => Promise<{ criadas: number; ignoradas: number } | string>; onClose: () => void; onFeito: (t: string) => void }) {
  const [kpi, setKpi] = useState(''); const [meta, setMeta] = useState(''); const [tipo, setTipo] = useState('')
  const [busca, setBusca] = useState(''); const [sel, setSel] = useState<Set<string>>(new Set()); const [aberto, setAberto] = useState<string | null>(null)
  const [fora, setFora] = useState<Set<string>>(new Set())   // campanhas desmarcadas (chave produto|campanha)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const chave = (p: string, c: string) => p + '\u0001' + c
  const maisComum = <T,>(xs: T[]): T | null => { const m = new Map<T, number>(); xs.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }

  const { produtos, kpis, tipos } = useMemo(() => {
    const porProd = new Map<string, Map<string, LinhaMeta[]>>()
    linhas.forEach((l) => { const p = (l.produto || '').trim(), c = (l.campanha || '').trim(); if (!p || !c) return; if (!porProd.has(p)) porProd.set(p, new Map()); const m = porProd.get(p)!; if (!m.has(c)) m.set(c, []); m.get(c)!.push(l) })
    const produtos = [...porProd.entries()].map(([p, m]) => ({ produto: p, cliente: clienteDe(p), campanhas: [...m.entries()].map(([c, ls]) => ({ campanha: c, ls })).sort((a, b) => a.campanha.localeCompare(b.campanha, 'pt-BR')), tipo: maisComum(linhas.filter((l) => (l.produto || '').trim() === p).map((l) => (l.tipo || '').trim()).filter(Boolean)) }))
      .sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
    const kpis = [...new Set(linhas.map((l) => (l.kpi || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    const tipos = [...new Set(linhas.map((l) => (l.tipo || '').trim()).filter(Boolean))].sort()
    return { produtos, kpis, tipos }
  }, [linhas])

  const kpiTxt = kpi.trim().toLowerCase()
  const fmtDoKpi = useMemo(() => maisComum(linhas.filter((l) => (l.kpi || '').trim().toLowerCase() === kpiTxt && l.meta_fmt).map((l) => l.meta_fmt as string)), [linhas, kpiTxt])   // eslint-disable-line react-hooks/exhaustive-deps
  const v = parseMeta(meta, fmtDoKpi)
  const existe = useMemo(() => new Set(linhas.filter((l) => (l.kpi || '').trim().toLowerCase() === kpiTxt).map((l) => chave((l.produto || '').trim().toLowerCase(), (l.campanha || '').trim().toLowerCase()))), [linhas, kpiTxt])

  const visiveis = produtos.filter((p) => !busca.trim() || p.cliente.toLowerCase().includes(busca.trim().toLowerCase()) || p.produto.toLowerCase().includes(busca.trim().toLowerCase()))
  const alvo = produtos.filter((p) => sel.has(p.produto)).flatMap((p) => p.campanhas.filter((c) => !fora.has(chave(p.produto, c.campanha))).map((c) => ({ p, c })))
  const novas = alvo.filter(({ p, c }) => !existe.has(chave(p.produto.toLowerCase(), c.campanha.toLowerCase())))
  const marcar = (p: string, on: boolean) => setSel((s) => { const n = new Set(s); on ? n.add(p) : n.delete(p); return n })

  async function salvar() {
    setErr('')
    if (!kpi.trim()) return setErr('Digite o nome do indicador.')
    if (!sel.size) return setErr('Escolha pelo menos um cliente.')
    if (!novas.length) return setErr(alvo.length ? 'Esse indicador já existe em todas as campanhas escolhidas. Para mudar a meta, edite na aba “Base de metas”.' : 'Escolha pelo menos uma campanha.')
    if (novas.length > 2000) return setErr('São mais de 2.000 campanhas de uma vez. Escolha menos clientes.')
    setBusy(true)
    const linhasNovas = novas.map(({ p, c }) => {
      const ref = c.ls[0]
      return { campanha: c.campanha, kpi: kpi.trim(), meta_num: v.num, meta_txt: v.txt, meta_fmt: v.fmt, mes: maisComum(c.ls.map((l) => l.mes || '').filter(Boolean)) ?? ref.mes, periodo: maisComum(c.ls.map((l) => l.periodo || '').filter(Boolean)) ?? ref.periodo, produto: p.produto, tipo: tipo.trim() || p.tipo }
    })
    const r = await criar(linhasNovas)
    setBusy(false)
    if (typeof r === 'string') return setErr(r)
    onFeito(`Indicador “${kpi.trim()}” criado em ${r.criadas.toLocaleString('pt-BR')} campanha${r.criadas === 1 ? '' : 's'} de ${sel.size} cliente${sel.size === 1 ? '' : 's'}${metaVazia(v) ? ' (sem meta ainda)' : ' com meta ' + fmtMeta(v)}.${r.ignoradas ? ` ${r.ignoradas} já existiam e foram mantidas.` : ''}`)
  }

  return (
    <Modal title="Novo indicador" onClose={() => !busy && onClose()} wide>
      {err && <Msg kind="erro">{err}</Msg>}
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm md:col-span-2"><span className="mb-1 block font-medium text-slate-600">Indicador (KPI) *</span>
          <input className={inp} list="novo-kpis" value={kpi} onChange={(e) => setKpi(e.target.value)} placeholder="Nome do indicador (ou escolha um existente)" autoFocus />
          <datalist id="novo-kpis">{kpis.map((k) => <option key={k} value={k} />)}</datalist></label>
        <label className="text-sm"><span className="mb-1 block font-medium text-slate-600">Meta</span>
          <input className={inp} value={meta} onChange={(e) => setMeta(e.target.value)} placeholder="85% · 00:04:30 · 650" />
          <span className="mt-1 block text-xs text-slate-500">{meta.trim() ? <>vai ficar <b className="text-ink">{fmtMeta(v) || 'sem meta'}</b></> : 'Pode deixar em branco e informar depois.'}</span></label>
        <label className="text-sm md:col-span-3"><span className="mb-1 block font-medium text-slate-600">Pilar (tipo)</span>
          <input className={inp + ' md:!w-72'} list="novo-tipos" value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Em branco = o do próprio cliente" />
          <datalist id="novo-tipos">{tipos.map((t) => <option key={t} value={t} />)}</datalist></label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-600">Clientes que recebem o indicador *</span>
        <input className={inp + ' !w-56'} placeholder="Buscar cliente…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar cliente" />
        <button type="button" className={btnG + ' ' + btnSm} onClick={() => setSel(new Set([...sel, ...visiveis.map((p) => p.produto)]))}>Marcar {busca.trim() ? 'os da busca' : 'todos'}</button>
        <button type="button" className={btnG + ' ' + btnSm} onClick={() => setSel(new Set())}>Limpar</button>
      </div>
      <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-[#e9ebf1]">
        {visiveis.map((p) => {
          const marcado = sel.has(p.produto), abre = aberto === p.produto
          const ativas = p.campanhas.filter((c) => !fora.has(chave(p.produto, c.campanha))).length
          return (
            <div key={p.produto} className="border-b border-[#eef0f4] last:border-0">
              <div className="flex items-center gap-2 px-3 py-2 text-sm">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"><input type="checkbox" checked={marcado} onChange={(e) => marcar(p.produto, e.target.checked)} /><span className="truncate font-medium text-ink">{p.cliente}</span></label>
                <span className="whitespace-nowrap text-xs text-slate-500">{marcado ? `${ativas} de ${p.campanhas.length}` : p.campanhas.length} campanha{p.campanhas.length === 1 ? '' : 's'}</span>
                <button type="button" className="text-xs font-medium text-turq hover:underline" onClick={() => setAberto(abre ? null : p.produto)}>{abre ? 'Fechar' : 'Escolher campanhas'}</button>
              </div>
              {abre && <div className="max-h-48 overflow-auto bg-[#fafbfd] px-9 py-2 text-[13px]">
                {p.campanhas.map((c) => { const k = chave(p.produto, c.campanha); return (
                  <label key={k} className="flex cursor-pointer items-center gap-2 py-0.5"><input type="checkbox" checked={!fora.has(k)} onChange={(e) => setFora((f) => { const n = new Set(f); e.target.checked ? n.delete(k) : n.add(k); return n })} />
                    <span className="truncate">{c.campanha}</span>{existe.has(chave(p.produto.toLowerCase(), c.campanha.toLowerCase())) && <span className="rounded bg-[#f1f2f7] px-1.5 text-[10px] text-slate-500">já tem este indicador</span>}</label>) })}
              </div>}
            </div>
          )
        })}
        {!visiveis.length && <p className="p-4 text-center text-sm text-slate-500">Nenhum cliente encontrado.</p>}
      </div>

      <p className="mt-3 text-xs text-slate-500">Mês e período de cada campanha seguem os das linhas que ela já tem na base. {sel.size ? <b className="text-ink">{novas.length.toLocaleString('pt-BR')} linha{novas.length === 1 ? '' : 's'} nova{novas.length === 1 ? '' : 's'}{alvo.length > novas.length ? ` (${alvo.length - novas.length} já existem e serão mantidas)` : ''}.</b> : null}</p>
      <div className="mt-3 flex justify-end gap-2">
        <button className={btnG} onClick={onClose} disabled={busy}>Cancelar</button>
        <button className={btnP} onClick={salvar} disabled={busy || !kpi.trim() || !sel.size}>{busy ? 'Criando…' : 'Criar indicador'}</button>
      </div>
    </Modal>
  )
}
