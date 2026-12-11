import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { todayStr } from '../lib/rules'
import { Card, Empty, Field, inp, Msg, btnG, btnP, btnSm } from '../components/ui'
import type { CsatRes, Resumo } from './Cockpit'

/**
 * 1:1 com analistas, em 3 blocos (~45–60 min):
 *  1 · Validação (15 min): abertura + os números fazem sentido? (prazo, carteira, jornada)
 *  2 · Acompanhamento (20 min): C-SAT da carteira, chamados, melhorias e ritmo de uso
 *  3 · Brainstorm e combinados (20 min): ideias para a Rocco, combinados do ciclo e fechamento
 * Os números vêm do cockpit (mesmo período); as anotações ficam em public.um_a_um (só gestores, migração 052).
 */
type Pessoa = { id: string; nome: string }
type Ideia = { id: string; texto: string; impacto: 1 | 2 | 3; esforco: 1 | 2 | 3 }
type Combinado = { id: string; texto: string; tipo: 'melhoria' | 'jornada' | 'outro'; prazo: string; feito: boolean }
type Conteudo = {
  abertura?: boolean; val?: Record<string, 'ok' | 'ajustar'>; n1?: string; n2?: string; n3?: string; precisa?: string
  ideias?: Ideia[]; combinados?: Combinado[]
}
type Reg = { id: string; analista_id: string; data: string; periodo_ini: string | null; periodo_fim: string | null; status: 'rascunho' | 'concluido'; conteudo: Conteudo; proxima_data: string | null }

const uid = () => Math.random().toString(36).slice(2, 10)
const br = (d: string | null) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '—')
const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null)
const fp = (v: number | null) => (v === null ? '—' : v + '%')
const NIVEL = ['', 'baixo', 'médio', 'alto']

const BLOCOS = [
  { k: 1, nome: 'Validação', min: 15, sub: 'Abertura e conferência dos números' },
  { k: 2, nome: 'Acompanhamento', min: 20, sub: 'O que os dados contam' },
  { k: 3, nome: 'Brainstorm e combinados', min: 20, sub: 'Novas ideias para a Rocco e próximos passos' },
]

export default function UmAUm() {
  const hoje = todayStr()
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [analista, setAnalista] = useState('')
  const [regs, setRegs] = useState<Reg[]>([])
  const [regId, setRegId] = useState<string | null>(null)
  const [bloco, setBloco] = useState(1)
  const [resumo, setResumo] = useState<Resumo[]>([])
  const [csat, setCsat] = useState<CsatRes | null>(null)
  const [erro, setErro] = useState('')
  const [salvo, setSalvo] = useState<'' | 'salvando' | 'salvo'>('')
  const timer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    supabase.from('profiles').select('id,nome').eq('perfil', 'analista').eq('ativo', true).or('so_metas.is.null,so_metas.eq.false').order('nome').then(({ data, error }) => {
      if (error) { setErro(error.message); return }
      setPessoas((data || []) as Pessoa[]); if (data?.length) setAnalista((a) => a || data[0].id)
    })
  }, [])

  const carregarRegs = useCallback(async () => {
    if (!analista) return
    const { data, error } = await supabase.from('um_a_um').select('id,analista_id,data,periodo_ini,periodo_fim,status,conteudo,proxima_data').eq('analista_id', analista).order('data', { ascending: false }).order('criado_em', { ascending: false })
    if (error) { setErro(error.message + ' (a migração 052 foi executada?)'); return }
    setRegs((data || []) as Reg[]); setRegId((data && data[0]?.id) || null); setBloco(1)
  }, [analista])
  useEffect(() => { carregarRegs() }, [carregarRegs])

  const reg = regs.find((r) => r.id === regId) || null
  const ini = reg?.periodo_ini || hoje.slice(0, 8) + '01', fim = reg?.periodo_fim || hoje

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [a, b] = await Promise.all([supabase.rpc('cockpit_resumo', { p_ini: ini, p_fim: fim }), supabase.rpc('cockpit_csat', { p_ini: ini, p_fim: fim })])
      if (!vivo) return
      if (a.error || b.error) { setErro((a.error || b.error)!.message); return }
      setResumo((a.data as Resumo[]) || []); setCsat(b.data as CsatRes)
    })()
    return () => { vivo = false }
  }, [ini, fim])

  const novo = async () => {
    const { data, error } = await supabase.from('um_a_um').insert({ analista_id: analista, data: hoje, periodo_ini: hoje.slice(0, 8) + '01', periodo_fim: hoje, conteudo: {} }).select('id,analista_id,data,periodo_ini,periodo_fim,status,conteudo,proxima_data').single()
    if (error) { setErro(error.message); return }
    setRegs((r) => [data as Reg, ...r]); setRegId((data as Reg).id); setBloco(1)
  }
  const remover = async () => {
    if (!reg || !window.confirm('Excluir este 1:1 e as anotações?')) return
    const { error } = await supabase.from('um_a_um').delete().eq('id', reg.id)
    if (error) { setErro(error.message); return }
    carregarRegs()
  }
  /** altera o registro local e salva em seguida (debounce) */
  const mudar = (p: Partial<Reg>, c?: Partial<Conteudo>) => {
    if (!reg) return
    const novoReg: Reg = { ...reg, ...p, conteudo: { ...reg.conteudo, ...(c || {}) } }
    setRegs((rs) => rs.map((r) => (r.id === reg.id ? novoReg : r))); setSalvo('salvando')
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      const { error } = await supabase.from('um_a_um').update({ data: novoReg.data, periodo_ini: novoReg.periodo_ini, periodo_fim: novoReg.periodo_fim, status: novoReg.status, conteudo: novoReg.conteudo, proxima_data: novoReg.proxima_data, atualizado_em: new Date().toISOString() }).eq('id', reg.id)
      if (error) { setErro(error.message); setSalvo('') } else setSalvo('salvo')
    }, 700)
  }

  /* números do analista no período */
  const d = useMemo(() => {
    const r = resumo.find((x) => x.id === analista); if (!r) return null
    const cs = (csat?.clientes || []).filter((c) => c.analista_id === analista)
    const n = cs.reduce((a, c) => a + c.n, 0), prom = cs.reduce((a, c) => a + c.prom, 0)
    const piores = cs.filter((c) => c.n >= 3).map((c) => ({ ...c, p: Math.round((c.prom / c.n) * 100) })).sort((a, b) => a.p - b.p || b.n - a.n).slice(0, 4)
    return { r, n, csat: pc(prom, n), piores, semResp: (csat?.carteira_sem_resposta || []).filter((c) => c.analista_id === analista).map((c) => c.cliente), prazo: pc(r.ativ_prazo - r.ativ_perdidas, r.ativ_prazo), jornada: pc(r.dias_com_jornada, r.dias_uteis), fixas: pc(r.fixas_feitas, r.fixas) }
  }, [resumo, csat, analista])

  const c = reg?.conteudo || {}
  const val = (k: string) => c.val?.[k]
  const setVal = (k: string, v: 'ok' | 'ajustar') => mudar({}, { val: { ...c.val, [k]: c.val?.[k] === v ? undefined : v } as Conteudo['val'] })
  const ideias = c.ideias || [], combinados = c.combinados || []
  const nome = pessoas.find((p) => p.id === analista)?.nome || ''

  const corpo = reg && (
    <>
    <div role="tablist" className="grid gap-2 sm:grid-cols-3">
      {BLOCOS.map((b) => (
        <button key={b.k} role="tab" aria-selected={bloco === b.k} onClick={() => setBloco(b.k)}
          className={'rounded-xl border p-3 text-left transition ' + (bloco === b.k ? 'border-[#6554A4] bg-[#6554A4] text-white' : 'border-[#E4E8F0] bg-white text-[#263653] hover:bg-[#F7F8FB]')}>
          <span className="text-sm font-bold">{b.k}. {b.nome}</span><span className={'ml-2 text-xs ' + (bloco === b.k ? 'text-white/80' : 'text-slate-400')}>{b.min} min</span>
          <span className={'block text-xs ' + (bloco === b.k ? 'text-white/80' : 'text-slate-500')}>{b.sub}</span>
        </button>
      ))}
    </div>

    {bloco === 1 && (
      <div className="space-y-3">
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">Abertura (5 min)</h2>
          <p className="mt-1 text-sm text-slate-600">Antes de abrir qualquer número: como foi o período, o que deu orgulho e o que pesou. Formato combinado: os dados são seus; vamos usar para aprender, não para julgar.</p>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!c.abertura} onChange={(e) => mudar({}, { abertura: e.target.checked })} /> Abertura feita e formato combinado</label>
        </Card>
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">Os números fazem sentido? (10 min)</h2>
          <p className="mt-1 text-sm text-slate-500">Leia em voz alta e diga se reflete a sua realidade. Marque o que confere e o que precisa de ajuste.</p>
          {!d ? <p className="mt-3 text-sm text-slate-500">Carregando os números…</p> : (
            <div className="mt-3 divide-y divide-[#E4E8F0]">
              <Linha titulo="Prazo das atividades" num={`${fp(d.prazo)} no prazo · ${d.r.ativ_perdidas} perdidas · ${d.r.ativ_atrasadas_total} atrasadas no total`} perg="O que está atrasado de verdade e o que é só cadastro desatualizado?" v={val('prazo')} on={(x) => setVal('prazo', x)} />
              <Linha titulo="Carteira de clientes" num={d.r.clientes.length ? d.r.clientes.join(', ') : 'Nenhum cliente atribuído'} perg="A lista está correta? Falta cliente ou sobra algum? Isso valida o C-SAT que sai dela." v={val('carteira')} on={(x) => setVal('carteira', x)} />
              <Linha titulo="Jornada" num={`${d.r.dias_com_jornada} de ${d.r.dias_uteis} dias úteis com jornada · fixas feitas ${fp(d.fixas)} (${d.r.fixas_feitas}/${d.r.fixas})`} perg="Os blocos e as tarefas fixas refletem o dia real? Quais fixas não fazem mais sentido ou estão faltando?" v={val('jornada')} on={(x) => setVal('jornada', x)} />
            </div>
          )}
        </Card>
        <Notas label="Anotações da conversa — bloco 1" valor={c.n1} on={(t) => mudar({}, { n1: t })} />
      </div>
    )}

    {bloco === 2 && (
      <div className="space-y-3">
        {d && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Num t="C-SAT positivo da carteira" v={fp(d.csat)} s={`${d.n} avaliações`} />
            <Num t="Chamados da carteira" v={String(d.r.chamados_carteira_abertos)} s={`abertos · ${d.r.chamados_carteira_periodo} no período · ${d.r.chamados_carteira_fora} fora do prazo`} />
            <Num t="Melhorias" v={String(d.r.melhorias_abertas)} s={`abertas · ${d.r.melhorias_atrasadas} atrasadas`} />
            <Num t="Atividades" v={fp(d.prazo)} s="no prazo no período" />
          </div>
        )}
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">C-SAT da carteira</h2>
          <p className="mt-1 text-sm text-slate-500">Clientes com menor % positivo (mín. 3 avaliações). O que você acha que explica? Vamos ler juntos os comentários no C-SAT Rocco → Comentários.</p>
          {d?.piores.length ? <ul className="mt-2 text-sm">{d.piores.map((p) => <li key={p.cliente} className="flex justify-between border-b border-[#E4E8F0] py-1.5"><span>{p.cliente}</span><b className="tabular-nums">{p.p}% <span className="font-normal text-slate-400">({p.n})</span></b></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">Sem clientes com avaliações suficientes no período.</p>}
          {!!d?.semResp.length && <p className="mt-2 text-xs text-slate-500">Sem nenhuma resposta no período: {d.semResp.join(', ')}.</p>}
        </Card>
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">Perguntas guia</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li><b>Chamados:</b> algum está travado e eu posso ajudar a destravar?</li>
            <li><b>Melhorias:</b> o que está bloqueando as atrasadas?</li>
            <li><b>Rotina de uso:</b> em que horários você rende mais? O que atrapalha seu dia? <span className="text-slate-400">(Meu cockpit → Linha do tempo mostra o seu ritmo)</span></li>
          </ul>
        </Card>
        <Notas label="Anotações da conversa — bloco 2" valor={c.n2} on={(t) => mudar({}, { n2: t })} />
      </div>
    )}

    {bloco === 3 && (
      <div className="space-y-3">
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">Brainstorm: novas coisas para a Rocco (15 min)</h2>
          <p className="mt-1 text-sm text-slate-500">Parta dos problemas que apareceram no bloco 2.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>Qual comentário de cliente se repete e ninguém resolve?</li>
            <li>O que você faz à mão toda semana que a ferramenta poderia fazer?</li>
            <li>Que informação você gostaria de ver no seu cockpit e hoje não vê?</li>
            <li>Se pudesse mudar uma coisa na Rocco amanhã, o quê?</li>
          </ul>
          <Lista vazio="Nenhuma ideia registrada ainda." itens={ideias.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 border-b border-[#E4E8F0] py-2 text-sm">
              <input className={inp + ' min-w-[200px] flex-1'} value={i.texto} onChange={(e) => mudar({}, { ideias: ideias.map((x) => (x.id === i.id ? { ...x, texto: e.target.value } : x)) })} aria-label="Ideia" />
              <Nivel rot="Impacto" v={i.impacto} on={(v) => mudar({}, { ideias: ideias.map((x) => (x.id === i.id ? { ...x, impacto: v } : x)) })} />
              <Nivel rot="Esforço" v={i.esforco} on={(v) => mudar({}, { ideias: ideias.map((x) => (x.id === i.id ? { ...x, esforco: v } : x)) })} />
              <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => mudar({}, { ideias: ideias.filter((x) => x.id !== i.id) })} aria-label="Remover ideia">remover</button>
            </li>))} />
          <button className={btnG + ' ' + btnSm + ' mt-2'} onClick={() => mudar({}, { ideias: [...ideias, { id: uid(), texto: '', impacto: 2, esforco: 2 }] })}>+ Ideia</button>
          <p className="mt-2 text-xs text-slate-400">Prioridade: alto impacto e baixo esforço primeiro.</p>
        </Card>
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">Combinados do próximo ciclo (5 min)</h2>
          <p className="mt-1 text-sm text-slate-500">Uma melhoria da Rocco que você “adota” e um ajuste na sua jornada.</p>
          <Lista vazio="Nenhum combinado ainda." itens={combinados.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 border-b border-[#E4E8F0] py-2 text-sm">
              <input type="checkbox" checked={m.feito} onChange={(e) => mudar({}, { combinados: combinados.map((x) => (x.id === m.id ? { ...x, feito: e.target.checked } : x)) })} aria-label="Feito" />
              <input className={inp + ' min-w-[200px] flex-1'} value={m.texto} onChange={(e) => mudar({}, { combinados: combinados.map((x) => (x.id === m.id ? { ...x, texto: e.target.value } : x)) })} aria-label="Combinado" />
              <select className={inp + ' !w-auto'} value={m.tipo} onChange={(e) => mudar({}, { combinados: combinados.map((x) => (x.id === m.id ? { ...x, tipo: e.target.value as Combinado['tipo'] } : x)) })} aria-label="Tipo"><option value="melhoria">Melhoria da Rocco</option><option value="jornada">Ajuste na jornada</option><option value="outro">Outro</option></select>
              <input type="date" className={inp + ' !w-auto'} value={m.prazo} onChange={(e) => mudar({}, { combinados: combinados.map((x) => (x.id === m.id ? { ...x, prazo: e.target.value } : x)) })} aria-label="Prazo" />
              <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => mudar({}, { combinados: combinados.filter((x) => x.id !== m.id) })} aria-label="Remover combinado">remover</button>
            </li>))} />
          <button className={btnG + ' ' + btnSm + ' mt-2'} onClick={() => mudar({}, { combinados: [...combinados, { id: uid(), texto: '', tipo: combinados.some((x) => x.tipo === 'melhoria') ? 'jornada' : 'melhoria', prazo: '', feito: false }] })}>+ Combinado</button>
        </Card>
        <Card>
          <h2 className="text-sm font-bold text-[#263653]">Fechamento (3 min)</h2>
          <p className="mt-1 text-sm text-slate-500">Releitura dos combinados e data do próximo 1:1.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-[200px_1fr]">
            <Field label="Próximo 1:1"><input type="date" className={inp} value={reg.proxima_data || ''} onChange={(e) => mudar({ proxima_data: e.target.value || null })} /></Field>
            <Field label="O que você precisa de mim?"><input className={inp} value={c.precisa || ''} onChange={(e) => mudar({}, { precisa: e.target.value })} /></Field>
          </div>
        </Card>
        <Notas label="Anotações da conversa — bloco 3" valor={c.n3} on={(t) => mudar({}, { n3: t })} />
      </div>
    )}

    <div className="flex justify-between">
      <button className={btnG + ' ' + btnSm} disabled={bloco === 1} onClick={() => setBloco(bloco - 1)}>← Bloco anterior</button>
      <button className={btnG + ' ' + btnSm} disabled={bloco === 3} onClick={() => setBloco(bloco + 1)}>Próximo bloco →</button>
    </div>
    </>
  )

  /* modo compartilhar tela: só a conversa deste analista, sem seletor, sem outras conversas e sem controles de gestão */
  const [tela, setTela] = useState(false)
  useEffect(() => {
    if (!tela) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setTela(false) }
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc)
  }, [tela])
  if (tela && reg) {
    return (
      <div className="fixed inset-0 z-50 overflow-auto bg-white p-5 sm:p-8">
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-[#263653]">1:1 · {nome} · {br(reg.data)}</h1>
            <span className="flex items-center gap-3"><span className="text-xs text-slate-400" aria-live="polite">{salvo === 'salvando' ? 'Salvando…' : salvo === 'salvo' ? 'Salvo' : ''}</span><button className={btnG + ' ' + btnSm} onClick={() => setTela(false)}>Sair (Esc)</button></span>
          </div>
          {erro && <Msg kind="erro">{erro}</Msg>}
          {corpo}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#263653]">1:1 com analistas</h1>
          <p className="text-sm text-slate-500">Três blocos: validar os números, acompanhar o que eles contam e criar juntos. Tudo o que está nesta tela foi escrito para ser visto pelo analista. Para compartilhar a tela, use “Compartilhar tela”: ela mostra só esta conversa, sem a lista de analistas.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Analista"><select className={inp} value={analista} onChange={(e) => setAnalista(e.target.value)}>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Field>
          <button className={btnP + ' ' + btnSm} onClick={novo} disabled={!analista}>+ Novo 1:1</button>
        </div>
      </div>
      {erro && <Msg kind="erro">{erro}</Msg>}

      {!reg ? <Empty>{nome ? `Nenhum 1:1 registrado com ${nome}. ` : ''}Clique em “Novo 1:1” para começar.</Empty> : (
        <>
          <Card className="!p-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Conversa"><select className={inp} value={reg.id} onChange={(e) => { setRegId(e.target.value); setBloco(1) }}>{regs.map((r) => <option key={r.id} value={r.id}>{br(r.data)} · {r.status === 'concluido' ? 'concluído' : 'em andamento'}</option>)}</select></Field>
              <Field label="Data do 1:1"><input type="date" className={inp} value={reg.data} onChange={(e) => mudar({ data: e.target.value })} /></Field>
              <Field label="Números de"><input type="date" className={inp} value={ini} max={fim} onChange={(e) => mudar({ periodo_ini: e.target.value })} /></Field>
              <Field label="até"><input type="date" className={inp} value={fim} min={ini} max={hoje} onChange={(e) => mudar({ periodo_fim: e.target.value })} /></Field>
              <span className="pb-2 text-xs text-slate-400" aria-live="polite">{salvo === 'salvando' ? 'Salvando…' : salvo === 'salvo' ? 'Salvo' : ''}</span>
              <div className="ml-auto flex gap-2">
                <button className={btnP + ' ' + btnSm} onClick={() => setTela(true)}>▶ Compartilhar tela</button>
                <button className={btnG + ' ' + btnSm} onClick={() => mudar({ status: reg.status === 'concluido' ? 'rascunho' : 'concluido' })}>{reg.status === 'concluido' ? 'Reabrir' : 'Marcar como concluído'}</button>
                <button className={btnG + ' ' + btnSm} onClick={remover}>Excluir</button>
              </div>
            </div>
          </Card>

          {corpo}
        </>
      )}
    </div>
  )
}

function Linha({ titulo, num, perg, v, on }: { titulo: string; num: string; perg: string; v?: 'ok' | 'ajustar'; on: (x: 'ok' | 'ajustar') => void }) {
  const b = (k: 'ok' | 'ajustar', t: string) => <button onClick={() => on(k)} aria-pressed={v === k} className={'rounded-lg border px-2.5 py-1 text-xs font-medium ' + (v === k ? (k === 'ok' ? 'border-green-600 bg-green-600 text-white' : 'border-amber-500 bg-amber-500 text-white') : 'border-[#E4E8F0] bg-white text-slate-600 hover:bg-[#F7F8FB]')}>{t}</button>
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-[240px] flex-1"><b className="text-sm text-[#263653]">{titulo}</b><p className="text-sm tabular-nums text-slate-800">{num}</p><p className="text-xs text-slate-500">{perg}</p></div>
      <div className="flex gap-1.5">{b('ok', 'Confere')}{b('ajustar', 'Ajustar')}</div>
    </div>
  )
}
const Num = ({ t, v, s }: { t: string; v: string; s: string }) => <div className="rounded-xl border border-[#E4E8F0] bg-white p-3"><p className="text-xs text-slate-500">{t}</p><p className="text-2xl font-bold tabular-nums text-[#263653]">{v}</p><p className="text-xs text-slate-500">{s}</p></div>
const Notas = ({ label, valor, on }: { label: string; valor?: string; on: (t: string) => void }) => <Card><Field label={label}><textarea className={inp + ' min-h-[110px]'} value={valor || ''} onChange={(e) => on(e.target.value)} /></Field></Card>
const Lista = ({ itens, vazio }: { itens: ReactNode[]; vazio: string }) => (itens.length ? <ul className="mt-2">{itens}</ul> : <p className="mt-2 text-sm text-slate-400">{vazio}</p>)
function Nivel({ rot, v, on }: { rot: string; v: 1 | 2 | 3; on: (v: 1 | 2 | 3) => void }) {
  return <label className="flex items-center gap-1 text-xs text-slate-500">{rot}<select className={inp + ' !w-auto !px-2 !py-1'} value={v} onChange={(e) => on(+e.target.value as 1 | 2 | 3)}>{[1, 2, 3].map((n) => <option key={n} value={n}>{NIVEL[n]}</option>)}</select></label>
}
