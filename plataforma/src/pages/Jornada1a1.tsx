import { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { todayStr } from '../lib/rules'
import { Msg, btnG, btnP, btnSm, inp } from '../components/ui'
import UmAUmAntigo from './UmAUm'
import ApresentacaoJornada from '../components/ApresentacaoJornada'
import {
  CsatCarteira, CsatCliente, Datas, ETAPAS_1A1, EtapaDef, EtapaN, RESULTADO_INFO, Resultado, TIPO_INFO, TipoItem,
  csatDaCarteira, dataBR, datasDoCiclo, datasPadrao, etapaDoDia, fimMes, fmtPct, inicioMes, nomeMes, nomeMesCurto,
  posicaoHoje, somarMeses, statusEtapa, sugerirOperacao, sugerirResultado, validarDatas,
  OPERACAO_TODAS,
} from '../lib/jornada1a1'

/**
 * Jornada 1:1 — linha do tempo mensal com os analistas, em 4 etapas:
 * Planejar → Executar → Checar → Ajustar. Os focos do Ajustar abrem o Planejar do mês seguinte.
 * Dados em ciclos_1a1 / ciclos_1a1_itens e imagens no bucket jornada-1a1 (migração 060, só gestores).
 */
type Pessoa = { id: string; nome: string }
type Ciclo = { id: string; analista_id: string; mes: string; datas: Datas; etapas_ok: number[]; resultado: Resultado | null }
type Item = { id: string; ciclo_id: string; etapa: EtapaN; tipo: TipoItem; texto: string; imagem: string | null; feito: boolean; ordem: number; criado_em: string; criado_por: string | null; cliente: string | null }
type CsatRes = { clientes: CsatCliente[] }

const BUCKET = 'jornada-1a1'
const CICLO_COLS = 'id,analista_id,mes,datas,etapas_ok,resultado'
const ITEM_COLS = 'id,ciclo_id,etapa,tipo,texto,imagem,feito,ordem,criado_em,criado_por,cliente'
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
const primeiroNome = (n: string) => n.split(/\s+/)[0]

/** Reduz a imagem antes de subir (máx. 1600 px, JPEG 85%). GIF vai como está. */
async function prepararImagem(f: File): Promise<Blob> {
  if (f.type === 'image/gif') return f
  const url = URL.createObjectURL(f)
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url })
    const k = Math.min(1, 1600 / Math.max(img.width, img.height))
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise<Blob>((ok) => c.toBlob((b) => ok(b || f), 'image/jpeg', 0.85))
  } finally { URL.revokeObjectURL(url) }
}

/** proprio: visão do analista — só a jornada dele; datas, conclusão de etapas e resultado ficam com o gestor. */
export default function Jornada1a1({ proprio = false }: { proprio?: boolean }) {
  const { profile } = useAuth()
  const eu = profile?.id || ''
  const hoje = todayStr()
  const [mes, setMes] = useState(inicioMes(hoje))
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [analista, setAnalista] = useState('')
  const [ciclosMes, setCiclosMes] = useState<Ciclo[]>([])
  const [itens, setItens] = useState<Item[]>([])
  const [herdados, setHerdados] = useState<Item[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [csat, setCsat] = useState<{ ant?: CsatRes; ant2?: CsatRes; atual?: CsatRes }>({})
  const [erro, setErro] = useState('')
  const [foco, setFoco] = useState<EtapaN | null>(null)
  const [metodo, setMetodo] = useState(false)
  const [antigos, setAntigos] = useState(false)
  const [zoom, setZoom] = useState<string | null>(null)
  const [carteira, setCarteira] = useState<string[]>([])
  const [apresentar, setApresentar] = useState(false)
  const colRefs = useRef<Record<number, HTMLDivElement | null>>({})

  const ciclo = ciclosMes.find((c) => c.analista_id === analista) || null
  const pessoa = pessoas.find((p) => p.id === analista)
  const mesAnt = somarMeses(mes, -1)

  useEffect(() => {
    if (proprio) { setPessoas(profile ? [{ id: profile.id, nome: profile.nome }] : []); setAnalista(eu); return }
    supabase.from('profiles').select('id,nome').eq('perfil', 'analista').eq('ativo', true).or('so_metas.is.null,so_metas.eq.false').order('nome') /* fora quem só usa o Cadastro de metas */.then(({ data, error }) => {
      if (error) { setErro(error.message); return }
      setPessoas((data || []) as Pessoa[]); if (data?.length) setAnalista((a) => a || data[0].id)
    })
  }, [proprio, eu]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setCarteira([]); if (!analista) return
    supabase.from('analista_clientes').select('cliente').eq('analista_id', analista).order('cliente')
      .then(({ data }) => setCarteira([...new Set(((data || []) as { cliente: string }[]).map((c) => c.cliente.trim()))]))
  }, [analista])

  const carregarMes = useCallback(async () => {
    let q = supabase.from('ciclos_1a1').select(CICLO_COLS).eq('mes', mes)
    if (proprio) q = q.eq('analista_id', eu)
    const { data, error } = await q
    if (error) { setErro(error.message + ' (a migração 060 foi executada?)'); return }
    setCiclosMes((data || []) as Ciclo[])
  }, [mes, proprio, eu])
  useEffect(() => { carregarMes() }, [carregarMes])

  // itens do ciclo + focos herdados do mês anterior
  useEffect(() => {
    let vivo = true
    ;(async () => {
      setItens([]); setHerdados([])
      if (!analista) return
      const [a, b] = await Promise.all([
        ciclo ? supabase.from('ciclos_1a1_itens').select(ITEM_COLS).eq('ciclo_id', ciclo.id).order('ordem') : Promise.resolve({ data: [], error: null }),
        supabase.from('ciclos_1a1').select('id').eq('analista_id', analista).eq('mes', mesAnt).maybeSingle(),
      ])
      if (!vivo) return
      if (a.error) { setErro(a.error.message); return }
      setItens((a.data || []) as Item[])
      if (b.data?.id) {
        const h = await supabase.from('ciclos_1a1_itens').select(ITEM_COLS).eq('ciclo_id', b.data.id).eq('tipo', 'foco').order('ordem')
        if (vivo && !h.error) setHerdados((h.data || []) as Item[])
      }
    })()
    return () => { vivo = false }
  }, [analista, ciclo?.id, mesAnt]) // eslint-disable-line react-hooks/exhaustive-deps

  // imagens: links temporários
  useEffect(() => {
    const falta = itens.filter((i) => i.imagem && !urls[i.imagem]).map((i) => i.imagem!)
    if (!falta.length) return
    supabase.storage.from(BUCKET).createSignedUrls(falta, 3600).then(({ data }) => {
      if (!data) return
      setUrls((u) => { const n = { ...u }; data.forEach((d) => { if (d.path && d.signedUrl) n[d.path] = d.signedUrl }); return n })
    })
  }, [itens]) // eslint-disable-line react-hooks/exhaustive-deps

  // C-SAT: mês anterior (Planejar), o anterior a ele (variação) e o mês corrente até hoje (Ajustar)
  useEffect(() => {
    let vivo = true
    const q = (ini: string, fim: string) => supabase.rpc('cockpit_csat', { p_ini: ini, p_fim: fim })
    const fimAtual = mes === inicioMes(hoje) ? hoje : fimMes(mes)
    Promise.all([q(mesAnt, fimMes(mesAnt)), q(somarMeses(mes, -2), fimMes(somarMeses(mes, -2))), q(mes, fimAtual)]).then(([a, b, c]) => {
      if (!vivo) return
      setCsat({ ant: (a.data as CsatRes) || undefined, ant2: (b.data as CsatRes) || undefined, atual: (c.data as CsatRes) || undefined })
    })
    return () => { vivo = false }
  }, [mes, mesAnt, hoje])

  const cs = useMemo(() => ({
    ant: csatDaCarteira(csat.ant?.clientes, analista),
    ant2: csatDaCarteira(csat.ant2?.clientes, analista),
    atual: csatDaCarteira(csat.atual?.clientes, analista),
  }), [csat, analista])

  /* ---------- ações ---------- */
  const iniciarCiclo = async () => {
    const { data, error } = await supabase.from('ciclos_1a1').insert({ analista_id: analista, mes, datas: datasPadrao(mes) }).select(CICLO_COLS).single()
    if (error) { setErro(error.message); return }
    setCiclosMes((c) => [...c, data as Ciclo])
  }
  const salvarCiclo = async (patch: Partial<Ciclo>) => {
    if (!ciclo) return
    setCiclosMes((cs) => cs.map((c) => (c.id === ciclo.id ? { ...c, ...patch } : c)))
    const { error } = await supabase.from('ciclos_1a1').update({ ...patch, atualizado_em: new Date().toISOString() }).eq('id', ciclo.id)
    if (error) { setErro(error.message); carregarMes() }
  }
  const alternarEtapa = (n: EtapaN) => {
    if (!ciclo) return
    const ok = ciclo.etapas_ok.includes(n) ? ciclo.etapas_ok.filter((x) => x !== n) : [...ciclo.etapas_ok, n].sort()
    salvarCiclo({ etapas_ok: ok })
  }
  const adicionar = async (etapa: EtapaN, tipo: TipoItem, texto: string, imagem: string | null = null, cliente: string | null = null) => {
    if (!ciclo) return
    const { data, error } = await supabase.from('ciclos_1a1_itens').insert({ ciclo_id: ciclo.id, etapa, tipo, texto, imagem, cliente, ordem: Date.now() / 1000 }).select(ITEM_COLS).single()
    if (error) { setErro(error.message); return }
    setItens((l) => [...l, data as Item])
  }
  /** Devolve a mensagem de erro (ou null se deu certo) — o compositor mostra junto do botão, onde a pessoa está olhando. */
  const subirImagem = async (etapa: EtapaN, f: File, legenda = '', cliente: string | null = null): Promise<string | null> => {
    const falha = (m: string) => { setErro(m); return m }
    if (!ciclo) return falha('Abra ou crie o ciclo do mês antes de anexar imagens.')
    if (!f.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif)$/i.test(f.name)) return falha('Só imagens (JPG, PNG, WEBP ou GIF).')
    try {
      const blob = await prepararImagem(f)
      if (blob.size > 5 * 1024 * 1024) return falha('A imagem tem mais de 5 MB. Reduza o tamanho ou envie um print.')
      const ext = blob.type === 'image/gif' ? 'gif' : 'jpg'
      const caminho = `${ciclo.id}/${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from(BUCKET).upload(caminho, blob, { contentType: blob.type, upsert: false })
      if (error) return falha('Não consegui subir a imagem: ' + error.message)
      const { data, error: e2 } = await supabase.from('ciclos_1a1_itens').insert({ ciclo_id: ciclo.id, etapa, tipo: 'imagem', texto: legenda, imagem: caminho, cliente, ordem: Date.now() / 1000 }).select(ITEM_COLS).single()
      if (e2) { await supabase.storage.from(BUCKET).remove([caminho]); return falha('A imagem subiu, mas não consegui registrar: ' + e2.message) }
      setItens((l) => [...l, data as Item])
      return null
    } catch (e) {
      return falha('Não consegui ler essa imagem (' + ((e as Error)?.message || 'formato não suportado pelo navegador') + '). Use JPG, PNG, WEBP ou GIF; fotos HEIC precisam ser convertidas.')
    }
  }
  const atualizar = async (id: string, patch: Partial<Item>) => {
    setItens((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)))
    const { error } = await supabase.from('ciclos_1a1_itens').update({ ...patch, atualizado_em: new Date().toISOString() }).eq('id', id)
    if (error) setErro(error.message)
  }
  const excluir = async (it: Item) => {
    if (!confirm('Excluir este registro?')) return
    setItens((l) => l.filter((i) => i.id !== it.id))
    const { error } = await supabase.from('ciclos_1a1_itens').delete().eq('id', it.id)
    if (error) { setErro(error.message); return }
    if (it.imagem) await supabase.storage.from(BUCKET).remove([it.imagem])
  }
  const marcarHerdado = async (it: Item) => {
    setHerdados((l) => l.map((i) => (i.id === it.id ? { ...i, feito: !i.feito } : i)))
    const { error } = await supabase.from('ciclos_1a1_itens').update({ feito: !it.feito, atualizado_em: new Date().toISOString() }).eq('id', it.id)
    if (error) setErro(error.message)
  }
  const irPara = (n: EtapaN) => {
    setFoco(n)
    colRefs.current[n]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    window.setTimeout(() => setFoco((f) => (f === n ? null : f)), 1400)
  }

  /* ---------- derivados ---------- */
  const datas = datasDoCiclo(mes, ciclo?.datas)
  const etapaHoje = etapaDoDia(mes, ciclo?.datas, hoje)
  const pos = posicaoHoje(mes, ciclo?.datas, hoje)
  const mesCorrente = mes === inicioMes(hoje)
  const porEtapa = (n: EtapaN) => itens.filter((i) => i.etapa === n).sort((a, b) => a.ordem - b.ordem)

  if (antigos) return (
    <div className="space-y-4">
      <button className={btnG + ' ' + btnSm} onClick={() => setAntigos(false)}>← Voltar para a Jornada 1:1</button>
      <UmAUmAntigo />
    </div>
  )

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-turq">Metodologia mensal</div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{proprio ? 'Minha jornada 1:1' : 'Jornada 1:1'}</h1>
          <p className="text-sm text-slate-500">Um ciclo PDCA por mês: Planejar, Executar, Checar e Ajustar. O que se define no Ajustar abre o mês seguinte.</p>
        </div>
        {analista && <button className={btnP + ' ' + btnSm} onClick={() => setApresentar(true)} title="Monta slides com o C-SAT de uma operação e o trabalho registrado sobre ela">Apresentar trabalho</button>}
        <button className={btnG + ' ' + btnSm} onClick={() => setMetodo((v) => !v)}>{metodo ? 'Ocultar metodologia' : 'Como funciona'}</button>
        {!proprio && <button className={btnG + ' ' + btnSm} onClick={() => setAntigos(true)}>Registros antigos</button>}
        <div className="flex items-center rounded-xl border border-linha bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <button className="botao rounded-lg px-2.5 py-1.5 text-slate-500 hover:bg-papel" onClick={() => setMes(somarMeses(mes, -1))} aria-label="Mês anterior">‹</button>
          <div className="min-w-[150px] text-center text-sm font-semibold capitalize text-ink">{nomeMes(mes)}</div>
          <button className="botao rounded-lg px-2.5 py-1.5 text-slate-500 hover:bg-papel" onClick={() => setMes(somarMeses(mes, 1))} aria-label="Próximo mês">›</button>
          {!mesCorrente && <button className="botao ml-1 rounded-lg px-2 py-1 text-xs font-medium text-turq hover:bg-papel" onClick={() => setMes(inicioMes(hoje))}>Hoje</button>}
        </div>
      </div>
      {erro && <div onClick={() => setErro('')}><Msg kind="erro">{erro}</Msg></div>}

      {metodo && <Metodologia />}
      {proprio && <div className="rounded-xl border border-linha bg-white px-4 py-3 text-sm text-slate-600">Aqui você registra a sua parte de cada etapa: anotações, ações, insights e prints. Só você e seus gestores veem esta jornada. Datas, conclusão das etapas e resultado são definidos com o gestor.</div>}

      {/* Time */}
      {!proprio && <div className="flex gap-3 overflow-x-auto pb-1">
        {pessoas.map((p) => {
          const c = ciclosMes.find((x) => x.analista_id === p.id)
          const eh = etapaDoDia(mes, c?.datas, hoje)
          const ativo = p.id === analista
          return (
            <button key={p.id} onClick={() => setAnalista(p.id)}
              className={'j-pessoa botao flex min-w-[210px] items-center gap-3 rounded-2xl border bg-white px-3.5 py-3 text-left ' + (ativo ? 'border-turq shadow-[0_0_0_3px_rgba(79,70,181,0.14)]' : 'border-linha')}>
              <span className={'flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-bold ' + (ativo ? 'bg-turq text-white' : 'bg-violet-100 text-violet-700')}>{iniciais(p.nome)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{p.nome}</span>
                {c ? (
                  <span className="mt-1.5 flex gap-1">
                    {ETAPAS_1A1.map((e) => {
                      const st = statusEtapa(e.n, c.etapas_ok, eh)
                      return <span key={e.n} title={e.nome} className="h-1.5 flex-1 rounded-full" style={{ background: st === 'concluida' ? e.cor : st === 'atual' ? e.cor + '55' : st === 'atrasada' ? '#f3c6c0' : '#e6e8ef' }} />
                    })}
                  </span>
                ) : <span className="mt-0.5 block text-xs text-slate-400">Ciclo não iniciado</span>}
              </span>
              {c?.resultado && <span className="h-2.5 w-2.5 flex-none rounded-full" title={RESULTADO_INFO[c.resultado].label} style={{ background: RESULTADO_INFO[c.resultado].cor }} />}
            </button>
          )
        })}
      </div>}

      {/* Linha do tempo */}
      <div className="j-palco relative overflow-hidden rounded-3xl bg-[#171a30] px-6 pb-7 pt-6 text-white md:px-10">
        <div className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-[#4f46b5] opacity-25 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <div className="text-xs uppercase tracking-[0.14em] text-white/50">Ciclo de {nomeMes(mes)}</div>
            <div className="text-xl font-semibold">{pessoa ? pessoa.nome : 'Selecione um analista'}</div>
          </div>
          {ciclo && <ResultadoChip ciclo={ciclo} />}
          {ciclo && <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/80">{ciclo.etapas_ok.length}/4 etapas concluídas</span>}
        </div>

        {!ciclo ? (
          <div className="relative mt-8 flex flex-col items-center rounded-2xl border border-dashed border-white/20 px-6 py-10 text-center">
            <div className="text-lg font-semibold">O ciclo de <span className="capitalize">{nomeMes(mes)}</span> ainda não começou</div>
            <p className="mt-1 max-w-lg text-sm text-white/60">Ao iniciar, as datas das 4 etapas seguem as semanas do mês{proprio ? ' (o gestor ajusta se precisar).' : ' e você pode ajustar depois.'}{herdados.length ? ` ${herdados.length} foco(s) do mês anterior já estão esperando no Planejar.` : ''}</p>
            {analista && <button className={btnP + ' mt-5 !bg-white !text-[#171a30] hover:!bg-white/90'} onClick={iniciarCiclo}>Iniciar ciclo de {nomeMesCurto(mes)}</button>}
          </div>
        ) : (
          <Trilho key={ciclo.id} gestor={!proprio} datas={datas} ciclo={ciclo} etapaHoje={etapaHoje} pos={pos} mostrarHoje={mesCorrente} hoje={hoje} itens={itens}
            onIr={irPara} onConcluir={alternarEtapa}
            onDatas={(n, p) => { const novo = { ...datas, [n]: p }; const e = validarDatas(novo); if (e) { setErro(e); return false } salvarCiclo({ datas: novo }); return true }} />
        )}
      </div>

      {/* Quadro das etapas */}
      {ciclo && (
        <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-4">
          {ETAPAS_1A1.map((e) => (
            <div key={e.n} ref={(el) => { colRefs.current[e.n] = el }}>
              <Coluna etapa={e} itens={porEtapa(e.n)} urls={urls} destaque={foco === e.n} eu={eu} proprio={proprio} analistaId={ciclo.analista_id} nomeAnalista={pessoa?.nome || ''}
                concluida={ciclo.etapas_ok.includes(e.n)} atual={etapaHoje === e.n}
                carteira={carteira} onAdd={(tipo, texto, cli) => adicionar(e.n, tipo, texto, null, cli)} onImg={(f, leg, cli) => subirImagem(e.n, f, leg, cli)}
                onUpd={atualizar} onDel={excluir} onZoom={setZoom}
                onSoltar={(id) => { const it = itens.find((i) => i.id === id); if (it && it.etapa !== e.n && (!proprio || it.criado_por === eu)) atualizar(id, { etapa: e.n, ordem: Date.now() / 1000 }) }}
                topo={e.n === 1 ? <PreJogo herdados={herdados} mesAnt={mesAnt} csat={cs.ant} csatAntes={cs.ant2} onMarcar={marcarHerdado} />
                  : e.n === 4 ? <FimDeJogo gestor={!proprio} ciclo={ciclo} antes={cs.ant} agora={cs.atual} parcial={mesCorrente} onResultado={(r) => salvarCiclo({ resultado: r })} />
                  : null} />
            </div>
          ))}
        </div>
      )}

      {apresentar && analista && <ApresentacaoJornada analistaId={analista} nome={pessoa?.nome || ''} carteira={carteira} onFechar={() => setApresentar(false)} />}
      {zoom && (
        <div className="janela-fundo fixed inset-0 z-[60] flex items-center justify-center bg-[#0b0d1a]/80 p-6" onClick={() => setZoom(null)}>
          <img src={zoom} alt="" className="janela max-h-full max-w-full rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  )
}

/* ---------- Linha do tempo ---------- */
function Trilho({ gestor, datas, ciclo, etapaHoje, pos, mostrarHoje, hoje, itens, onIr, onConcluir, onDatas }: {
  gestor: boolean; datas: Required<Datas>; ciclo: Ciclo; etapaHoje: number; pos: number; mostrarHoje: boolean; hoje: string; itens: Item[]
  onIr: (n: EtapaN) => void; onConcluir: (n: EtapaN) => void; onDatas: (n: EtapaN, p: { ini: string; fim: string }) => boolean
}) {
  const [pronto, setPronto] = useState(false)
  const [editando, setEditando] = useState<EtapaN | null>(null)
  useEffect(() => { const t = requestAnimationFrame(() => setPronto(true)); return () => cancelAnimationFrame(t) }, [])
  const preenchido = Math.max(pos, ...ciclo.etapas_ok.map((n) => n / 4 - 0.125), 0)
  return (
    <div className="relative mt-7">
      {/* trilho */}
      <div className="relative mx-[12.5%] h-1.5 rounded-full bg-white/10">
        <div className="j-trilho absolute inset-y-0 left-0 w-full rounded-full bg-gradient-to-r from-[#7c74e8] via-[#3bb8c3] to-[#5cc58a]"
          style={{ transform: `scaleX(${pronto ? Math.min(1, Math.max(0, (preenchido - 0.125) / 0.75)) : 0})` }} />
        {mostrarHoje && pos > 0 && pos < 1 && (
          <div className="j-hoje absolute top-1/2" style={{ left: `${((pos - 0.125) / 0.75) * 100}%` }}>
            <div className="absolute -top-9 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#171a30] shadow">Hoje · {dataBR(hoje)}</div>
            <div className="absolute -translate-x-1/2 -translate-y-1/2"><span className="j-pulso block h-4 w-4 rounded-full border-[3px] border-white bg-[#3bb8c3]" /></div>
          </div>
        )}
      </div>
      {/* pilares */}
      <div className="relative -mt-[18px] grid grid-cols-2 gap-y-6 md:grid-cols-4">
        {ETAPAS_1A1.map((e) => {
          const st = statusEtapa(e.n, ciclo.etapas_ok, etapaHoje)
          const p = datas[String(e.n) as '1']
          const qtd = itens.filter((i) => i.etapa === e.n).length
          return (
            <div key={e.n} className="flex flex-col items-center px-2 text-center">
              <button onClick={() => onIr(e.n)} title={`Ir para ${e.nome}`}
                className={'j-no botao flex h-[42px] w-[42px] items-center justify-center rounded-full border-[3px] text-base font-bold ' + (st === 'concluida' ? 'border-transparent text-white' : st === 'atual' ? 'border-white bg-[#171a30] text-white' : st === 'atrasada' ? 'border-[#f08c7e] bg-[#171a30] text-[#f08c7e]' : 'border-white/20 bg-[#171a30] text-white/50')}
                style={st === 'concluida' ? { background: e.cor } : st === 'atual' ? { boxShadow: `0 0 0 6px ${e.cor}55` } : undefined}>
                {st === 'concluida' ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12l5 5 9-10" /></svg> : e.n}
              </button>
              <div className="mt-3 text-[15px] font-semibold">{e.nome}</div>
              <div className="text-xs text-white/55">{e.titulo}</div>
              {editando === e.n ? (
                <EditarDatas p={p} onCancel={() => setEditando(null)} onOk={(np) => { if (onDatas(e.n, np)) setEditando(null) }} />
              ) : gestor ? (
                <button className="botao mt-2 rounded-full bg-white/[0.07] px-3 py-1 text-xs text-white/80 hover:bg-white/15" onClick={() => setEditando(e.n)} title="Alterar datas">
                  {dataBR(p.ini)} – {dataBR(p.fim)}
                </button>
              ) : <span className="mt-2 rounded-full bg-white/[0.07] px-3 py-1 text-xs text-white/80">{dataBR(p.ini)} – {dataBR(p.fim)}</span>}
              <div className="mt-2 flex items-center gap-2 text-[11px]">
                <span className={'rounded-full px-2 py-0.5 font-semibold ' + (st === 'concluida' ? 'bg-[#5cc58a]/20 text-[#8fe0b0]' : st === 'atual' ? 'bg-white/15 text-white' : st === 'atrasada' ? 'bg-[#f08c7e]/20 text-[#f6b2a8]' : 'bg-white/5 text-white/45')}>
                  {st === 'concluida' ? 'Concluída' : st === 'atual' ? 'Em andamento' : st === 'atrasada' ? 'Pendente' : 'Próxima'}
                </span>
                <span className="text-white/45">{qtd} {qtd === 1 ? 'registro' : 'registros'}</span>
              </div>
              {gestor && <button className="botao mt-2 text-[11px] font-medium text-white/50 underline-offset-2 hover:text-white hover:underline" onClick={() => onConcluir(e.n)}>
                {st === 'concluida' ? 'Reabrir etapa' : 'Concluir etapa'}
              </button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function EditarDatas({ p, onOk, onCancel }: { p: { ini: string; fim: string }; onOk: (p: { ini: string; fim: string }) => void; onCancel: () => void }) {
  const [ini, setIni] = useState(p.ini), [fim, setFim] = useState(p.fim)
  return (
    <div className="janela mt-2 w-full max-w-[220px] rounded-xl bg-white p-2.5 text-left text-ink shadow-xl">
      <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Início</label>
      <input type="date" className={inp + ' !py-1 !text-xs'} value={ini} onChange={(e) => setIni(e.target.value)} />
      <label className="mt-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Fim</label>
      <input type="date" className={inp + ' !py-1 !text-xs'} value={fim} onChange={(e) => setFim(e.target.value)} />
      <div className="mt-2 flex justify-end gap-1.5">
        <button className={btnG + ' ' + btnSm} onClick={onCancel}>Cancelar</button>
        <button className={btnP + ' ' + btnSm} onClick={() => onOk({ ini, fim })}>Salvar</button>
      </div>
    </div>
  )
}

function ResultadoChip({ ciclo }: { ciclo: Ciclo }) {
  if (!ciclo.resultado) return null
  const r = RESULTADO_INFO[ciclo.resultado]
  return <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: r.cor + '33', color: '#fff', boxShadow: `inset 0 0 0 1px ${r.cor}` }}>Resultado: {r.label}</span>
}

/* ---------- Colunas ---------- */
function Coluna({ etapa, itens, urls, destaque, concluida, atual, topo, eu, proprio, analistaId, nomeAnalista, carteira, onAdd, onImg, onUpd, onDel, onZoom, onSoltar }: {
  carteira: string[]; eu: string; proprio: boolean; analistaId: string; nomeAnalista: string; etapa: EtapaDef; itens: Item[]; urls: Record<string, string>; destaque: boolean; concluida: boolean; atual: boolean; topo: ReactNode
  onAdd: (tipo: TipoItem, texto: string, cliente: string | null) => void; onImg: (f: File, legenda: string, cliente: string | null) => void
  onUpd: (id: string, patch: Partial<Item>) => void; onDel: (it: Item) => void; onZoom: (u: string) => void; onSoltar: (id: string) => void
}) {
  const [sobre, setSobre] = useState(false)
  const [roteiro, setRoteiro] = useState(false)
  const drop = (ev: DragEvent) => {
    ev.preventDefault(); setSobre(false)
    const id = ev.dataTransfer.getData('text/j1a1')
    if (id) { onSoltar(id); return }
    const f = ev.dataTransfer.files?.[0]; if (f) onImg(f, '', null)
  }
  return (
    <section onDragOver={(ev) => { ev.preventDefault(); setSobre(true) }} onDragLeave={() => setSobre(false)} onDrop={drop}
      className={'j-coluna flex h-full flex-col rounded-2xl border bg-white ' + (destaque ? 'j-destaque ' : '') + (sobre ? 'border-dashed' : 'border-linha')}
      style={{ borderColor: sobre || destaque ? etapa.cor : undefined }}>
      <header className="rounded-t-2xl px-4 pb-3 pt-4" style={{ background: etapa.claro }}>
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: etapa.cor }}>{etapa.n}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-ink">{etapa.nome}</div>
            <div className="truncate text-xs text-slate-500">{etapa.quem}</div>
          </div>
          {concluida ? <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#2f7a4d]">Concluída</span>
            : atual ? <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold" style={{ color: etapa.cor }}>Agora</span> : null}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">{etapa.objetivo}</p>
        <button className="botao mt-2 text-[11px] font-semibold" style={{ color: etapa.cor }} onClick={() => setRoteiro((v) => !v)}>
          {roteiro ? 'Ocultar roteiro' : 'Roteiro da conversa'}
        </button>
        {roteiro && (
          <ul className="janela mt-2 space-y-1">
            {etapa.roteiro.map((r) => <li key={r} className="flex gap-2 text-xs text-slate-700"><span style={{ color: etapa.cor }}>•</span>{r}</li>)}
          </ul>
        )}
      </header>
      <div className="flex flex-1 flex-col gap-2.5 p-3">
        {topo}
        {itens.map((it) => <Cartao key={it.id} it={it} carteira={carteira} url={it.imagem ? urls[it.imagem] : undefined} podeEditar={!proprio || it.criado_por === eu}
          autor={it.criado_por === analistaId ? (proprio ? 'Você' : primeiroNome(nomeAnalista)) : it.criado_por ? 'Gestor' : ''} onUpd={onUpd} onDel={onDel} onZoom={onZoom} />)}
        {!itens.length && !topo && <div className="rounded-xl border border-dashed border-linha px-3 py-6 text-center text-xs text-slate-400">Nada registrado ainda. Escreva abaixo, cole um print ou arraste uma imagem.</div>}
        <div className="mt-auto pt-1"><Compositor etapa={etapa} carteira={carteira} onAdd={onAdd} onImg={onImg} /></div>
      </div>
    </section>
  )
}

function Cartao({ it, url, podeEditar, autor, carteira, onUpd, onDel, onZoom }: { it: Item; url?: string; carteira: string[]; podeEditar: boolean; autor: string; onUpd: (id: string, p: Partial<Item>) => void; onDel: (it: Item) => void; onZoom: (u: string) => void }) {
  const [edit, setEdit] = useState(false)
  const [txt, setTxt] = useState(it.texto)
  useEffect(() => setTxt(it.texto), [it.texto])
  const t = TIPO_INFO[it.tipo]
  const salvar = () => { setEdit(false); if (txt.trim() !== it.texto) onUpd(it.id, { texto: txt.trim() }) }
  const marcavel = it.tipo === 'acao' || it.tipo === 'foco' || it.tipo === 'oportunidade'
  return (
    <article draggable={!edit && podeEditar} onDragStart={(ev) => { ev.dataTransfer.setData('text/j1a1', it.id); ev.dataTransfer.effectAllowed = 'move' }}
      className={'j-cartao group relative rounded-xl border border-linha bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ' + (it.feito ? 'opacity-70' : '')}>
      <div className="flex items-center gap-2">
        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ color: t.cor, background: t.fundo }}>{t.label}</span>
        <span className="text-[10px] text-slate-400">{dataBR(it.criado_em.slice(0, 10))}{autor ? ' · ' + autor : ''}</span>
        {it.cliente && !edit && <span className="truncate rounded-full bg-[#f1f2f7] px-2 py-0.5 text-[10px] font-semibold text-slate-600" title="Operação">{it.cliente}</span>}
        {podeEditar && <div className="j-acoes ml-auto flex gap-0.5">
          {!edit && <button className="botao rounded-md px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-papel hover:text-ink" onClick={() => setEdit(true)}>Editar</button>}
          <button className="botao rounded-md px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-red-50 hover:text-red-600" onClick={() => onDel(it)}>Excluir</button>
        </div>}
      </div>
      {it.imagem && (
        url ? <img src={url} alt="" onClick={() => onZoom(url)} className="mt-2 max-h-56 w-full cursor-zoom-in rounded-lg border border-linha object-cover" />
          : <div className="mt-2 h-32 animate-pulse rounded-lg bg-papel" />
      )}
      {edit ? (
        <textarea autoFocus className={inp + ' mt-2 min-h-[72px] !text-sm'} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={(e) => { if (e.currentTarget.closest('article')?.contains(e.relatedTarget as Node)) return; salvar() }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) salvar(); if (e.key === 'Escape') { setTxt(it.texto); setEdit(false) } }} />
      ) : null}
      {edit && <SeletorOperacao carteira={carteira} valor={it.cliente} onChange={(c) => { onUpd(it.id, { cliente: c }); salvar() }} />}
      {edit ? null : (it.texto || !it.imagem) && (
        <div className="mt-2 flex items-start gap-2">
          {marcavel && (
            <button onClick={() => onUpd(it.id, { feito: !it.feito })} title={it.feito ? 'Desmarcar' : 'Marcar como feito'}
              className={'botao mt-0.5 flex h-[18px] w-[18px] flex-none items-center justify-center rounded-md border-2 ' + (it.feito ? 'border-[#2f7a4d] bg-[#2f7a4d] text-white' : 'border-slate-300 bg-white')}>
              {it.feito && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M5 12l5 5 9-10" /></svg>}
            </button>
          )}
          <p onDoubleClick={() => podeEditar && setEdit(true)} className={'whitespace-pre-wrap text-sm leading-relaxed text-ink ' + (it.feito ? 'line-through decoration-slate-400' : '')}>{it.texto || <span className="text-slate-400">Sem texto</span>}</p>
        </div>
      )}
    </article>
  )
}

function Compositor({ etapa, carteira, onAdd, onImg }: { etapa: EtapaDef; carteira: string[]; onAdd: (tipo: TipoItem, texto: string, cliente: string | null) => void; onImg: (f: File, legenda: string, cliente: string | null) => Promise<string | null> }) {
  const tiposTexto = etapa.tipos.filter((t) => t !== 'imagem')
  const [tipo, setTipo] = useState<TipoItem>(tiposTexto[0])
  const [txt, setTxt] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [op, setOp] = useState<string | null>(null)
  const [opManual, setOpManual] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!opManual) setOp(sugerirOperacao(txt, carteira)) }, [txt, carteira, opManual])
  const limpar = () => { setTxt(''); setOpManual(false); setOp(null) }
  const enviar = () => { const v = txt.trim(); if (!v) return; onAdd(tipo, v, op); limpar() }
  const tecla = (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }
  const anexar = async (f: File) => {
    setAviso(''); setEnviando(true)
    try { const m = await onImg(f, txt.trim(), op); if (m) setAviso(m); else limpar() } catch (e) { setAviso((e as Error).message) } finally { setEnviando(false) }
  }
  const colar = async (e: ClipboardEvent) => {
    const f = (Array.from(e.clipboardData.files) as File[]).find((x) => x.type.startsWith('image/'))
    if (!f) return
    e.preventDefault(); await anexar(f)
  }
  return (
    <div className="rounded-xl border border-linha bg-papel/60 p-2">
      <div className="mb-1.5 flex flex-wrap gap-1">
        {tiposTexto.map((t) => (
          <button key={t} onClick={() => setTipo(t)} className="etapa-chip rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={tipo === t ? { background: TIPO_INFO[t].cor, color: '#fff' } : { background: '#fff', color: TIPO_INFO[t].cor }}>{TIPO_INFO[t].label}</button>
        ))}
      </div>
      <textarea rows={2} value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={tecla} onPaste={colar}
        placeholder={enviando ? 'Enviando imagem…' : `Escreva e tecle Enter · cole um print com Ctrl+V`}
        className="w-full resize-none rounded-lg border border-transparent bg-white px-2.5 py-2 text-sm text-ink placeholder:text-slate-400 focus:border-turq focus:outline-none focus:ring-[3px] focus:ring-turq/15" />
      {carteira.length > 0 && <SeletorOperacao carteira={carteira} valor={op} sugerido={!opManual && !!op} onChange={(c) => { setOp(c); setOpManual(true) }} />}
      {aviso && <p className="mt-1.5 rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700" role="alert" onClick={() => setAviso('')}>{aviso}</p>}
      <div className="mt-1.5 flex items-center gap-2">
        <button className="botao rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white" onClick={() => arquivo.current?.click()}>+ Imagem</button>
        <input ref={arquivo} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await anexar(f) }} />
        {enviando && <span className="text-xs text-slate-500" role="status">Enviando imagem…</span>}
        <button className={btnP + ' ' + btnSm + ' ml-auto'} disabled={!txt.trim()} onClick={enviar} style={{ background: etapa.cor }}>Adicionar</button>
      </div>
    </div>
  )
}

function SeletorOperacao({ carteira, valor, sugerido, onChange }: { carteira: string[]; valor: string | null; sugerido?: boolean; onChange: (c: string | null) => void }) {
  return (
    <label className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
      <span className="font-semibold">Operação</span>
      <select value={valor ?? ''} onChange={(e) => onChange(e.target.value || null)}
        className="min-w-0 flex-1 truncate rounded-md border border-[#d9dce5] bg-white px-1.5 py-1 text-[11px] text-ink focus:border-turq focus:outline-none">
        <option value="">Nenhuma</option>
        <option value={OPERACAO_TODAS}>Todos</option>
        {carteira.map((c) => <option key={c} value={c}>{c}</option>)}
        {valor && valor !== OPERACAO_TODAS && !carteira.includes(valor) && <option value={valor}>{valor}</option>}
      </select>
      {sugerido && <span className="text-[10px] text-turq" title="Sugerida pelo texto">sugerida</span>}
    </label>
  )
}

/* ---------- Blocos especiais ---------- */
function PreJogo({ herdados, mesAnt, csat, csatAntes, onMarcar }: { herdados: Item[]; mesAnt: string; csat: CsatCarteira; csatAntes: CsatCarteira; onMarcar: (it: Item) => void }) {
  const delta = csat.pct != null && csatAntes.pct != null ? csat.pct - csatAntes.pct : null
  return (
    <>
      <div className="rounded-xl border border-[#dcd9f5] bg-gradient-to-br from-white to-[#f4f3fd] p-3">
        <div className="text-[10px] font-bold uppercase tracking-wide text-turq">C-SAT da carteira · {nomeMes(mesAnt)}</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-ink">{fmtPct(csat.pct)}</span>
          {delta != null && <span className={'text-xs font-semibold ' + (delta >= 0 ? 'text-[#2f7a4d]' : 'text-red-600')}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1).replace('.', ',')} p.p.</span>}
          <span className="ml-auto text-[11px] text-slate-400">{csat.n.toLocaleString('pt-BR')} respostas</span>
        </div>
        {csat.clientes.length > 0 ? (
          <div className="mt-2 space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Operações com menor C-SAT</div>
            {csat.clientes.slice(0, 4).map((c) => (
              <div key={c.cliente} className="flex items-center gap-2 text-xs">
                <span className="w-28 truncate text-slate-600">{c.cliente}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e9e8f6]"><span className="block h-full rounded-full bg-turq" style={{ width: `${Math.min(100, c.pct ?? 0)}%` }} /></span>
                <span className="w-11 text-right font-semibold text-ink">{fmtPct(c.pct)}</span>
              </div>
            ))}
          </div>
        ) : <div className="mt-1 text-xs text-slate-400">Sem respostas de C-SAT na carteira nesse mês.</div>}
      </div>
      {herdados.length > 0 && (
        <div className="rounded-xl border border-[#cfe5d7] bg-[#f3faf5] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wide text-[#2f7a4d]">Focos definidos em {nomeMes(mesAnt)}</div>
          <div className="mt-2 space-y-1.5">
            {herdados.map((h) => (
              <button key={h.id} onClick={() => onMarcar(h)} className="botao flex w-full items-start gap-2 text-left text-sm text-ink">
                <span className={'mt-0.5 flex h-[18px] w-[18px] flex-none items-center justify-center rounded-md border-2 ' + (h.feito ? 'border-[#2f7a4d] bg-[#2f7a4d] text-white' : 'border-[#9cc9ad] bg-white')}>
                  {h.feito && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M5 12l5 5 9-10" /></svg>}
                </span>
                <span className={h.feito ? 'text-slate-500 line-through' : ''}>{h.texto}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">Marque o que foi tratado.</div>
        </div>
      )}
    </>
  )
}

function FimDeJogo({ gestor, ciclo, antes, agora, parcial, onResultado }: { gestor: boolean; ciclo: Ciclo; antes: CsatCarteira; agora: CsatCarteira; parcial: boolean; onResultado: (r: Resultado | null) => void }) {
  const sug = sugerirResultado(antes.pct, agora.pct)
  return (
    <div className="rounded-xl border border-[#cfe5d7] bg-gradient-to-br from-white to-[#f1f8f3] p-3">
      <div className="text-[10px] font-bold uppercase tracking-wide text-[#2f7a4d]">Houve melhora?</div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-white p-2 shadow-[inset_0_0_0_1px_#e3eee7]"><div className="text-[10px] text-slate-500">Mês anterior</div><div className="text-lg font-bold text-ink">{fmtPct(antes.pct)}</div></div>
        <div className="rounded-lg bg-white p-2 shadow-[inset_0_0_0_1px_#e3eee7]"><div className="text-[10px] text-slate-500">Este mês{parcial ? ' (parcial)' : ''}</div><div className="text-lg font-bold text-ink">{fmtPct(agora.pct)}</div></div>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        {(Object.keys(RESULTADO_INFO) as Resultado[]).map((r) => {
          const on = ciclo.resultado === r, info = RESULTADO_INFO[r]
          return (
            <button key={r} disabled={!gestor} onClick={() => gestor && onResultado(on ? null : r)} className="disabled:cursor-default etapa-chip rounded-lg px-2 py-1.5 text-xs font-semibold"
              style={on ? { background: info.cor, color: '#fff' } : { background: '#fff', color: info.cor, boxShadow: `inset 0 0 0 ${!ciclo.resultado && sug === r ? 2 : 1}px ${info.cor}${!ciclo.resultado && sug === r ? '' : '55'}` }}>
              {info.label}
            </button>
          )
        })}
      </div>
      {gestor && sug && !ciclo.resultado && <div className="mt-1.5 text-[11px] text-slate-500">Pelo C-SAT, a sugestão é <b style={{ color: RESULTADO_INFO[sug].cor }}>{RESULTADO_INFO[sug].label.toLowerCase()}</b>.</div>}
      <div className="mt-1.5 text-[11px] text-slate-500">Registre abaixo os <b>focos do próximo mês</b>: eles entram no Planejar do próximo mês.</div>
    </div>
  )
}

function Metodologia() {
  return (
    <div className="janela grid gap-3 rounded-2xl border border-linha bg-white p-4 md:grid-cols-4">
      {ETAPAS_1A1.map((e, i) => (
        <div key={e.n} className="relative rounded-xl p-3" style={{ background: e.claro }}>
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: e.cor }}>{e.n}</span>
            <span className="text-sm font-semibold text-ink">{e.nome}</span>
            {i < 3 && <span className="ml-auto text-slate-400">→</span>}
            {i === 3 && <span className="ml-auto text-[11px] font-semibold text-[#2f7a4d]">↺ volta ao 1</span>}
          </div>
          <div className="mt-1 text-xs font-medium text-slate-700">{e.titulo} · {e.quem}</div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{e.objetivo}</p>
        </div>
      ))}
    </div>
  )
}
