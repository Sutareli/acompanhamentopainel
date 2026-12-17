import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { todayStr } from '../lib/rules'
import { btnG, btnP } from './ui'
import {
  CsatCliente, ETAPAS_1A1, EtapaN, RESULTADO_INFO, Resultado, TIPO_INFO, TipoItem,
  csatOperacoes, daOperacao, fimMes, fmtPct, inicioMes, mesesEntre, nomeMes, nomeMesCurto, periodoExtenso, somarMeses,
  OPERACAO_TODAS,
} from '../lib/jornada1a1'

/**
 * Apresentação do trabalho de um analista numa operação: escolhe operação(ões) e período e
 * monta slides em tela cheia com o C-SAT mês a mês e o que foi registrado em cada etapa da Jornada 1:1.
 */
type Ciclo = { id: string; mes: string; resultado: Resultado | null }
type Item = { id: string; ciclo_id: string; etapa: EtapaN; tipo: TipoItem; texto: string; imagem: string | null; feito: boolean; cliente: string | null; criado_em: string }
type Dados = { ciclos: Ciclo[]; itens: (Item & { mes: string })[]; csat: { mes: string; n: number; pct: number | null }[]; urls: Record<string, string> }

export default function ApresentacaoJornada({ analistaId, nome, carteira, onFechar }: { analistaId: string; nome: string; carteira: string[]; onFechar: () => void }) {
  const hoje = todayStr()
  const [ops, setOps] = useState<string[]>([])
  const [ini, setIni] = useState(somarMeses(inicioMes(hoje), -2))
  const [fim, setFim] = useState(inicioMes(hoje))
  const [dados, setDados] = useState<Dados | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [i, setI] = useState(0)
  const [zoom, setZoom] = useState<{ url: string; legenda: string } | null>(null)
  const [natural, setNatural] = useState(false)
  const [cheia, setCheia] = useState(!!document.fullscreenElement)
  useEffect(() => { const f = () => setCheia(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  const alternarTela = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined); else document.documentElement.requestFullscreen?.().catch(() => undefined) }
  const opcoesMes = useMemo(() => mesesEntre(somarMeses(inicioMes(hoje), -11), inicioMes(hoje)).reverse(), [hoje])

  const montar = async () => {
    if (!ops.length) { setErro('Escolha ao menos uma operação.'); return }
    if (ini > fim) { setErro('O mês inicial está depois do final.'); return }
    setErro(''); setCarregando(true)
    /* tela cheia precisa ser pedida no próprio clique (antes de qualquer espera), senão o navegador recusa */
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => undefined)
    try {
      const meses = mesesEntre(ini, fim)
      const { data: cs, error: e1 } = await supabase.from('ciclos_1a1').select('id,mes,resultado').eq('analista_id', analistaId).gte('mes', ini).lte('mes', fim).order('mes')
      if (e1) throw e1
      const ciclos = (cs || []) as Ciclo[]
      let itens: (Item & { mes: string })[] = []
      if (ciclos.length) {
        const { data: it, error: e2 } = await supabase.from('ciclos_1a1_itens').select('id,ciclo_id,etapa,tipo,texto,imagem,feito,cliente,criado_em').in('ciclo_id', ciclos.map((c) => c.id)).order('criado_em')
        if (e2) throw e2
        const mesDe = new Map(ciclos.map((c) => [c.id, c.mes]))
        itens = ((it || []) as Item[]).filter((x) => daOperacao(x.cliente, ops)).map((x) => ({ ...x, mes: mesDe.get(x.ciclo_id)! }))
      }
      const csatMes = await Promise.all(meses.map(async (m) => {
        const f = m === inicioMes(hoje) ? hoje : fimMes(m)
        const { data } = await supabase.rpc('cockpit_csat', { p_ini: m, p_fim: f })
        const r = csatOperacoes((data as { clientes: CsatCliente[] } | null)?.clientes, ops)
        return { mes: m, n: r.n, pct: r.pct }
      }))
      const caminhos = itens.filter((x) => x.imagem).map((x) => x.imagem!)
      const urls: Record<string, string> = {}
      if (caminhos.length) {
        const { data } = await supabase.storage.from('jornada-1a1').createSignedUrls(caminhos, 3600)
        data?.forEach((d) => { if (d.path && d.signedUrl) urls[d.path] = d.signedUrl })
      }
      setDados({ ciclos, itens, csat: csatMes, urls }); setI(0)
    } catch (e) { setErro((e as Error).message); if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined) } finally { setCarregando(false) }
  }

  const sair = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
    onFechar()
  }, [onFechar])

  /* ---------- slides ---------- */
  const slides = useMemo(() => {
    if (!dados) return []
    const S: { titulo: string; corpo: ReactNode }[] = []
    const titulo = ops.join(' · ')
    const comDados = dados.csat.filter((c) => c.pct != null)
    const primeiro = comDados[0], ultimo = comDados[comDados.length - 1]
    const delta = primeiro && ultimo && primeiro !== ultimo ? ultimo.pct! - primeiro.pct! : null
    const porEtapa = (n: EtapaN) => dados.itens.filter((x) => x.etapa === n)

    S.push({ titulo: 'Capa', corpo: (
      <div className="flex h-full flex-col justify-center">
        <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#8f8ae6]">Plano de ação · Jornada 1:1</div>
        <div role="heading" aria-level={1} className="mt-4 max-w-5xl text-6xl font-semibold leading-[1.05] tracking-tight text-white">{titulo}</div>
        <p className="mt-5 text-2xl text-white/60">{nome} · {periodoExtenso(ini, fim)}</p>
        {primeiro && (
          <div className="mt-14 flex flex-wrap items-end gap-10">
            <Numero rotulo={`C-SAT em ${nomeMes(primeiro.mes)}`} valor={fmtPct(primeiro.pct)} />
            {ultimo && ultimo !== primeiro && <><span className="mb-4 text-4xl text-white/30">→</span><Numero rotulo={`C-SAT em ${nomeMes(ultimo.mes)}${ultimo.mes === inicioMes(hoje) ? ' (parcial)' : ''}`} valor={fmtPct(ultimo.pct)} /></>}
            {delta != null && <div className={'mb-3 rounded-full px-4 py-2 text-xl font-semibold ' + (Math.abs(delta) < 0.05 ? 'bg-white/10 text-white/70' : delta > 0 ? 'bg-[#5cc58a]/20 text-[#8fe0b0]' : 'bg-[#f08c7e]/20 text-[#f6b2a8]')}>{Math.abs(delta) < 0.05 ? 'estável' : (delta > 0 ? '↑ ' : '↓ ') + Math.abs(delta).toFixed(1).replace('.', ',') + ' p.p.'}</div>}
          </div>
        )}
        <p className="mt-10 text-lg text-white/45">{dados.itens.length} {dados.itens.length === 1 ? 'registro' : 'registros'} da Jornada 1:1 sobre esta operação no período</p>
      </div>
    ) })

    const max = Math.max(100, ...dados.csat.map((c) => c.pct ?? 0))
    S.push({ titulo: 'Como o C-SAT evoluiu', corpo: (
      <div className="flex h-full flex-col">
        <Cabeca k="Resultado" t="Como o C-SAT da operação evoluiu" s="C-SAT mês a mês (notas 4 e 5 sobre o total) e quantos registros de trabalho houve em cada mês" />
        <div className="mt-10 flex flex-1 items-end gap-6 pb-2">
          {dados.csat.map((c) => {
            const regs = dados.itens.filter((x) => x.mes === c.mes).length
            return (
              <div key={c.mes} className="flex flex-1 flex-col items-center">
                <div className="mb-3 text-3xl font-semibold tabular-nums">{fmtPct(c.pct)}</div>
                <div className="flex h-[38vh] w-full max-w-[160px] items-end rounded-xl bg-white/[0.05]">
                  <div className="ap-barra w-full rounded-xl bg-gradient-to-t from-[#4f46b5] to-[#3bb8c3]" style={{ height: `${((c.pct ?? 0) / max) * 100}%` }} />
                </div>
                <div className="mt-3 text-lg font-semibold capitalize">{nomeMes(c.mes)}</div>
                <div className="text-sm text-white/50">{c.n.toLocaleString('pt-BR')} respostas{c.mes === inicioMes(hoje) ? ' · parcial' : ''}</div>
                <div className={'mt-2 rounded-full px-3 py-1 text-xs font-semibold ' + (regs ? 'bg-white/10 text-white/80' : 'text-white/30')}>{regs ? `${regs} ${regs === 1 ? 'registro' : 'registros'} de trabalho` : 'sem registros'}</div>
              </div>
            )
          })}
        </div>
      </div>
    ) })

    const lista = (n: EtapaN, k: string, t: string, s: string) => {
      const its = porEtapa(n); if (!its.length) return
      const textos = its.filter((x) => x.texto.trim())
      const imgs = its.filter((x) => x.imagem && dados.urls[x.imagem])
      S.push({ titulo: t, corpo: (
        <div className="flex h-full flex-col">
          <Cabeca k={k} t={t} s={s} />
          <div className={'mt-8 grid min-h-0 flex-1 gap-6 ' + (imgs.length ? 'grid-cols-[1.1fr_1fr]' : 'grid-cols-1')}>
            <ul className="min-h-0 space-y-3 overflow-auto pr-2">
              {textos.map((x) => (
                <li key={x.id} className="flex gap-4 rounded-2xl bg-white/[0.06] px-5 py-4">
                  {(x.tipo === 'acao' || x.tipo === 'foco') ? (
                    <span className={'mt-1 flex h-6 w-6 flex-none items-center justify-center rounded-md text-sm font-bold ' + (x.feito ? 'bg-[#5cc58a] text-[#0f1122]' : 'border-2 border-white/30')}>{x.feito ? '✓' : ''}</span>
                  ) : <span className="mt-2.5 h-2 w-2 flex-none rounded-full" style={{ background: TIPO_INFO[x.tipo].cor === '#4a5078' ? '#9aa0c4' : TIPO_INFO[x.tipo].cor }} />}
                  <div className="min-w-0">
                    <p className="text-xl leading-relaxed">{x.texto}</p>
                    <p className="mt-1 text-sm text-white/45">{cap(nomeMesCurto(x.mes))} · {TIPO_INFO[x.tipo].label}{x.tipo === 'acao' ? (x.feito ? ' · concluída' : ' · em andamento') : ''}{ops.length > 1 && x.cliente && x.cliente !== OPERACAO_TODAS ? ' · ' + x.cliente : x.cliente === OPERACAO_TODAS ? ' · todas as operações' : ''}</p>
                  </div>
                </li>
              ))}
            </ul>
            {imgs.length > 0 && (
              <div className="grid min-h-0 auto-rows-fr gap-3 overflow-hidden" style={{ gridTemplateColumns: imgs.length > 1 ? '1fr 1fr' : '1fr' }}>
                {imgs.slice(0, 4).map((x) => (
                  <figure key={x.id} className="group relative min-h-0 cursor-zoom-in overflow-hidden rounded-2xl bg-white/5" onClick={() => { setNatural(false); setZoom({ url: dados.urls[x.imagem!], legenda: x.texto }) }} title="Clique para ampliar">
                    <img src={dados.urls[x.imagem!]} alt={x.texto} className="h-full w-full object-contain" />
                    <span className="absolute right-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white/80 opacity-0 transition-opacity group-hover:opacity-100">🔍 Ampliar</span>
                    {x.texto && <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 px-3 pb-2 pt-6 text-sm">{x.texto}</figcaption>}
                  </figure>
                ))}
              </div>
            )}
          </div>
        </div>
      ) })
    }
    lista(1, ETAPAS_1A1[0].nome, 'O que identificamos', 'Oportunidades que os dados mostraram e o que decidimos atacar')
    lista(2, ETAPAS_1A1[1].nome, 'O que fizemos na operação', 'Ações em campo, conversas e o que foi resolvido')
    lista(3, ETAPAS_1A1[2].nome, 'O que aprendemos', 'Devolutiva do analista: o que mudou e o que descobrimos')

    const focos = porEtapa(4)
    const comResultado = dados.ciclos.filter((c) => c.resultado)
    if (focos.length || comResultado.length) S.push({ titulo: 'Resultado e próximos passos', corpo: (
      <div className="flex h-full flex-col">
        <Cabeca k={ETAPAS_1A1[3].nome} t="Resultado e próximos passos" s="Como cada mês fechou e o que vem a seguir" />
        {comResultado.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-3">
            {comResultado.map((c) => (
              <div key={c.id} className="rounded-2xl bg-white/[0.06] px-5 py-3">
                <div className="text-sm capitalize text-white/50">{nomeMes(c.mes)}</div>
                <div className="text-xl font-semibold" style={{ color: c.resultado === 'melhorou' ? '#8fe0b0' : c.resultado === 'piorou' ? '#f6b2a8' : '#f2d27a' }}>{RESULTADO_INFO[c.resultado!].label}</div>
              </div>
            ))}
          </div>
        )}
        <ul className="mt-8 min-h-0 space-y-3 overflow-auto">
          {focos.filter((x) => x.texto.trim()).map((x) => (
            <li key={x.id} className="flex gap-4 rounded-2xl bg-white/[0.06] px-5 py-4">
              <span className="mt-1 text-[#8fe0b0]">→</span>
              <div><p className="text-xl">{x.texto}</p><p className="mt-1 text-sm text-white/45">{cap(nomeMesCurto(x.mes))} · {TIPO_INFO[x.tipo].label}</p></div>
            </li>
          ))}
        </ul>
      </div>
    ) })

    if (!dados.itens.length) S.push({ titulo: 'Sem registros', corpo: (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <h2 className="text-4xl font-semibold" style={{ color: '#fff' }}>Nenhum registro marcado com {ops.length > 1 ? 'essas operações' : 'esta operação'} no período</h2>
        <p className="mt-4 max-w-2xl text-xl text-white/55">Na Jornada 1:1, marque a operação em cada registro (o campo "Operação" logo abaixo do texto) para que ele entre nesta apresentação.</p>
      </div>
    ) })
    return S
  }, [dados, ops, nome, ini, fim, hoje])

  useEffect(() => {
    if (!dados) return
    const tecla = (e: KeyboardEvent) => {
      if (zoom) { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setZoom(null) } return }
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); setI((x) => Math.min(slides.length - 1, x + 1)) }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
      if (e.key === 'Escape' && !document.fullscreenElement) sair()
      if (e.key === 'f' || e.key === 'F') alternarTela()
    }
    window.addEventListener('keydown', tecla); return () => window.removeEventListener('keydown', tecla)
  }, [dados, slides.length, sair, zoom])

  /* ---------- configuração ---------- */
  if (!dados) return (
    <div className="janela-fundo fixed inset-0 z-[60] flex items-center justify-center bg-[#0b0d1a]/60 p-4" onClick={onFechar}>
      <div className="janela w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-turq">Apresentar trabalho</div>
        <h2 className="mt-1 text-xl font-semibold text-ink">O que foi feito numa operação</h2>
        <p className="mt-1 text-sm text-slate-500">Monta slides com o C-SAT da operação mês a mês e tudo o que {nome.split(' ')[0]} registrou sobre ela na Jornada 1:1.</p>
        <div className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Operação</div>
        {carteira.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {carteira.map((c) => {
              const on = ops.includes(c)
              return <button key={c} onClick={() => setOps(on ? ops.filter((x) => x !== c) : [...ops, c])}
                className={'botao rounded-full border px-3 py-1.5 text-sm ' + (on ? 'border-transparent' : 'border-[#d9dce5] text-slate-700 hover:border-slate-400')} style={on ? { background: '#171a30', color: '#fff' } : { background: '#fff' }}>{c}</button>
            })}
          </div>
        ) : <p className="mt-2 text-sm text-slate-500">A carteira deste analista está vazia. Cadastre as operações em Cockpit → Carteiras.</p>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">De
            <select className="mt-1 w-full rounded-lg border border-[#d9dce5] bg-white px-2.5 py-2 text-sm capitalize normal-case text-ink" value={ini} onChange={(e) => setIni(e.target.value)}>
              {opcoesMes.map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Até
            <select className="mt-1 w-full rounded-lg border border-[#d9dce5] bg-white px-2.5 py-2 text-sm normal-case text-ink" value={fim} onChange={(e) => setFim(e.target.value)}>
              {opcoesMes.map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
            </select>
          </label>
        </div>
        {erro && <p className="mt-3 text-sm text-red-600">{erro}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button className={btnG} onClick={onFechar}>Cancelar</button>
          <button className={btnP} disabled={carregando || !ops.length} onClick={montar}>{carregando ? 'Montando…' : 'Apresentar'}</button>
        </div>
      </div>
    </div>
  )

  /* ---------- slides em tela cheia ---------- */
  const s = slides[i]
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#0f1122] text-white">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-[#4f46b5] opacity-20 blur-3xl" />
      <div key={i} className="ap-slide relative min-h-0 flex-1 px-[6vw] pb-6 pt-[6vh]">{s?.corpo}</div>
      <div className="relative flex items-center gap-3 px-[6vw] pb-5">
        <div className="flex flex-1 gap-1.5">
          {slides.map((x, k) => <button key={k} title={x.titulo} onClick={() => setI(k)} className={'h-1.5 flex-1 rounded-full ' + (k <= i ? 'bg-white/80' : 'bg-white/15')} />)}
        </div>
        <span className="w-16 text-center text-sm tabular-nums text-white/50">{i + 1}/{slides.length}</span>
        <button className="botao rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-30" disabled={i === 0} onClick={() => setI(i - 1)}>◀</button>
        <button className="botao rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-30" disabled={i === slides.length - 1} onClick={() => setI(i + 1)}>▶</button>
        <button className="botao rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={alternarTela} title="Tecla F">{cheia ? 'Sair da tela cheia' : 'Tela cheia'}</button>
        <button className="botao rounded-lg px-3 py-1.5 text-sm text-white/60 hover:bg-white/10 hover:text-white" onClick={sair}>Fechar</button>
      </div>
      {zoom && (
        <div className="absolute inset-0 z-10 flex flex-col bg-[#0b0d1a]/95" role="dialog" aria-label="Imagem ampliada" onClick={() => setZoom(null)}>
          <div className={'min-h-0 flex-1 p-6 ' + (natural ? 'overflow-auto' : 'flex items-center justify-center')}>
            <img src={zoom.url} alt={zoom.legenda} onClick={(e) => { e.stopPropagation(); setNatural((v) => !v) }}
              className={'rounded-lg shadow-2xl ' + (natural ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain')} style={natural ? { width: '220%' } : undefined} />
          </div>
          <div className="flex items-center gap-3 px-6 pb-4 text-sm text-white/70">
            <span className="min-w-0 flex-1 truncate">{zoom.legenda}</span>
            <span className="text-white/40">Clique na imagem para {natural ? 'reduzir' : 'ampliar mais'} · Esc ou clique fora para voltar</span>
            <button className="botao rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20" onClick={(e) => { e.stopPropagation(); setZoom(null) }}>Fechar</button>
          </div>
        </div>
      )}
    </div>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return <div><div className="text-sm text-white/50">{rotulo}</div><div className="text-7xl font-semibold tabular-nums tracking-tight">{valor}</div></div>
}
function Cabeca({ k, t, s }: { k: string; t: string; s: string }) {
  return (
    <div>
      <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#8f8ae6]">{k}</div>
      <h2 className="mt-2 text-5xl font-semibold tracking-tight" style={{ color: '#fff' }}>{t}</h2>
      <p className="mt-2 text-xl text-white/50">{s}</p>
    </div>
  )
}
