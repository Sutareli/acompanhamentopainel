import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CsatRes, Resumo } from './Cockpit'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { todayStr } from '../lib/rules'
import { Empty, Msg } from '../components/ui'
import { calcular, Chave, faltas, lerRegra, limitesDoMes, Linha, mesAnterior, meses, nivel, NIVEIS, nomeMes, ordenarPor, Pessoa, PILARES, proximosPassos, Regra, REGRA } from '../ranking/regra'
import '../ranking/ranking.css'

/**
 * Ranking de analistas, fechado por mês (guardiões não entram; só a gestão vê).
 * As contas ficam em src/ranking/regra.ts; a regra é uma só para todos os gestores (ranking_config, migração 067).
 */
const R = Math.round
const f1 = (v: number) => String(R(v * 10) / 10).replace('.', ',')
export const sinal = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v)
export const pt = (v: number) => (Math.abs(v) === 1 ? 'ponto' : 'pontos')
export const img = (n: string) => `/ranking/${n}.webp`
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** Quem lidera segura o troféu; os demais, a pose do próprio nível. */
const pose = (l: Linha, i: number) => img(i === 0 ? 'trofeu' : l.nota === null ? 'feliz' : nivel(l.nota).img)

async function buscarMes(mes: string, hoje: string): Promise<Pessoa[]> {
  const [p_ini, p_fim] = limitesDoMes(mes, hoje)
  const [a, b, c] = await Promise.all([supabase.rpc('cockpit_resumo', { p_ini, p_fim }), supabase.rpc('cockpit_csat', { p_ini, p_fim }), supabase.rpc('ranking_entregas', { p_ini, p_fim })])
  const erro = a.error || b.error || c.error
  if (erro) throw new Error(erro.message)
  const cs = new Map<string, { n: number; ok: number }>()
  for (const x of (b.data as CsatRes).clientes) if (x.analista_id) { const s = cs.get(x.analista_id) ?? { n: 0, ok: 0 }; cs.set(x.analista_id, { n: s.n + x.n, ok: s.ok + x.prom }) }
  const ent = new Map((c.data as { id: string; total: number; vencidas: number }[]).map((x) => [x.id, x]))
  return (a.data as Resumo[]).filter((r) => r.perfil === 'analista').map((r) => {
    const e = ent.get(r.id)
    return { id: r.id, nome: r.nome, temCarteira: r.clientes.length > 0, m: {
      csat: cs.get(r.id) ?? { n: 0, ok: 0 },
      entregas: { n: e?.total ?? 0, ok: (e?.total ?? 0) - (e?.vencidas ?? 0) },
      chamados: { n: r.chamados_carteira_periodo, ok: r.chamados_carteira_periodo - r.chamados_carteira_fora },
      jornada: { n: r.dias_uteis, ok: r.dias_com_jornada },
    } }
  })
}

export default function CockpitRanking() {
  const { profile } = useAuth()
  const hoje = todayStr()
  const lista = useMemo(() => meses(hoje), [hoje])
  const [mes, setMes] = useState(lista[lista.length - 1])
  const ant = mesAnterior(mes)
  const [dados, setDados] = useState<{ mes: string; atual: Pessoa[]; anterior: Pessoa[] | null } | null>(null)
  const [salva, setSalva] = useState<Regra>(REGRA)
  const [regra, setRegra] = useState<Regra>(REGRA)
  const [regraLida, setRegraLida] = useState(false)
  const [por, setPor] = useState<Chave | null>(null)
  const [aberta, setAberta] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [gravando, setGravando] = useState(false)

  const lerDoBanco = useCallback(async () => {
    const r = await supabase.from('ranking_config').select('regra').maybeSingle()
    if (r.error) { setErro(r.error.message); return }
    const x = lerRegra(r.data?.regra); setSalva(x); setRegra(x); setRegraLida(true)
  }, [])
  useEffect(() => { lerDoBanco() }, [lerDoBanco])
  useEffect(() => {
    let vivo = true
    Promise.all([buscarMes(mes, hoje), ant ? buscarMes(ant, hoje) : null])
      .then(([atual, anterior]) => { if (vivo) { setDados({ mes, atual, anterior }); setErro('') } })
      .catch((e: Error) => { if (vivo) { setDados(null); setErro(e.message) } })
    return () => { vivo = false }
  }, [mes, ant, hoje])

  const linhas = useMemo(() => (dados ? calcular(dados.atual, regra) : []), [dados, regra])
  const antes = useMemo(() => (dados?.anterior ? new Map(calcular(dados.anterior, regra).map((l) => [l.id, l])) : null), [dados, regra])

  async function salvar() {
    setGravando(true); setAviso('')
    const r = await supabase.from('ranking_config').update({ regra, alterado_por: profile!.id, alterado_em: new Date().toISOString() }).eq('id', true).select('id')
    setGravando(false)
    if (r.error || !r.data?.length) { setErro(r.error?.message ?? 'Você não tem permissão para mudar a regra.'); return }
    setErro(''); setSalva(regra); setAviso('Regra salva para todos os gestores.')
  }

  const seletor = (
    <div className="cab">
      <div><h2 className="t">Ranking de analistas</h2><p>Fechamento por mês. Clique em uma pessoa para ver de onde vem a nota.</p></div>
      <div className="seg" role="group" aria-label="Mês">{lista.map((m) => <button key={m} aria-pressed={m === mes} onClick={() => { setMes(m); setAberta(null) }}>{cap(nomeMes(m))}</button>)}</div>
    </div>
  )
  if (!dados || dados.mes !== mes || !regraLida) return <div className="rk">{seletor}{erro ? <Msg kind="erro">{erro}</Msg> : <p>Carregando…</p>}</div>
  if (!linhas.length) return <div className="rk">{seletor}<Empty>Sem analistas no período.</Empty></div>

  const ordem = ordenarPor(linhas, por), fora = linhas.filter((l) => !ordem.includes(l)), comNota = linhas.filter((l) => l.nota !== null)
  const fechado = mes < hoje.slice(0, 7)
  const val = (l: Linha) => (por ? R(l.p[por].valor!) + '%' : String(R(l.nota!)))
  const num = (l: Linha | undefined) => { const v = !l ? null : por ? l.p[por].valor : l.nota; return v === null ? null : R(v) }
  const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const notaTime = comNota.length ? R(media(comNota.map((l) => l.nota!))) : null
  const notasAntes = antes ? [...antes.values()].flatMap((l) => (l.nota === null ? [] : [l.nota])) : []
  const difTime = notaTime !== null && notasAntes.length ? notaTime - R(media(notasAntes)) : null
  const [lider, segundo] = ordem, pilar = PILARES.find((p) => p.k === por)
  const evolucao = comNota.flatMap((l) => { const a = antes?.get(l.id)?.nota; return a === undefined || a === null ? [] : [{ l, de: R(a), d: R(l.nota!) - R(a) }] }).sort((a, b) => b.d - a.d)[0]
  const forca = comNota.length ? PILARES.flatMap((p) => { const xs = comNota.filter((l) => l.p[p.k].pts !== null); return xs.length ? [{ p, pts: media(xs.map((l) => l.p[p.k].pts!)), valor: media(xs.map((l) => l.p[p.k].valor!)) }] : [] }).sort((a, b) => b.pts - a.pts) : []
  const cartaoPilar = (titulo: string, x: (typeof forca)[number]) => <div><h4>{titulo}</h4><b>{x.p.nome}</b><p>Média de {f1(x.valor)}% para uma meta de {f1(regra.meta[x.p.k])}%.</p></div>
  const difLider = lider && segundo && !por ? R(lider.nota!) - R(segundo.nota!) : null

  return (
    <div className="rk">
      {seletor}
      {erro && <Msg kind="erro">{erro}</Msg>}
      <section className="hero">
        <img className="ondas" src={img('ondas')} alt="" />
        <div className="txt">
          <h3>{lider ? `${lider.nome} lidera ${por ? 'em ' + pilar!.nome.toLowerCase() : nomeMes(mes)}` : 'Ainda sem notas neste mês'}</h3>
          <p>{!lider ? 'Falta amostra para fechar a nota. Veja abaixo o que falta para cada pessoa.'
            : por ? `${pilar!.dica}: ${val(lider)} em ${nomeMes(mes)}.`
            : <>{nivel(lider.nota!).nome}, com {R(lider.nota!)} {pt(R(lider.nota!))}.{segundo && (difLider === 0 ? ` ${segundo.nome} vem logo atrás, com a mesma nota arredondada.` : ` A diferença para ${segundo.nome} é de ${difLider} ${pt(difLider!)}.`)}</>}</p>
          <div className="kp">
            {notaTime !== null && <div><b>{notaTime}</b><span>nota média do time{difTime !== null && `, ${sinal(difTime)} no mês`}</span></div>}
            <div><b>{comNota.length} de {linhas.length}</b><span>analistas com nota</span></div>
          </div>
          <img src={img('logo')} alt="AlmavivA Experience, Projetos Estratégicos" />
        </div>
        <div className="pod">{[1, 0, 2].map((i) => { const l = ordem[i]; return !l ? <div key={i} /> : (
          <button key={i} className={'p' + (i + 1)} aria-label={`${i + 1}º lugar, ${l.nome}, ${val(l)}. Ver detalhe`} onClick={() => { setAberta(l.id); document.getElementById('rk-' + l.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }}>
            <img src={pose(l, i)} alt="" />
            <div className="bl"><strong>{i + 1}º {l.nome}</strong><b>{val(l)}</b><span>{l.nota === null ? 'Sem nota geral' : nivel(l.nota).nome}</span></div>
          </button>) })}</div>
      </section>

      <section className="dest">
        <div><h4>Maior evolução</h4>{evolucao && evolucao.d > 0
          ? <><b>{evolucao.l.nome}, +{evolucao.d} {pt(evolucao.d)}</b><p>Foi de {evolucao.de} para {R(evolucao.l.nota!)} em um mês.</p></>
          : <><b>{!ant ? 'Começa em dezembro' : evolucao ? 'Sem alta no mês' : 'Sem comparação'}</b><p>{!ant ? 'Novembro é o primeiro mês do ranking.' : evolucao ? 'Ninguém subiu de nota.' : 'Ninguém tem nota nos dois meses.'}</p></>}</div>
        {forca.length > 1 && <>{cartaoPilar('Ponto forte do time', forca[0])}{cartaoPilar('Onde o time mais pode ganhar', forca[forca.length - 1])}</>}
      </section>

      <div className="cab">
        <div><h2 className="t">Classificação</h2><p>{pilar ? pilar.dica + ', em ordem de resultado.' : 'As cores mostram quantos pontos cada pilar somou na nota.'}</p></div>
        <div className="seg" role="group" aria-label="Ordenar por">
          <button aria-pressed={!por} onClick={() => setPor(null)}>Nota geral</button>
          {PILARES.map((p) => <button key={p.k} aria-pressed={por === p.k} onClick={() => setPor(p.k)}><i style={{ background: p.cor }} />{p.nome}</button>)}
        </div>
      </div>
      {ordem.map((l, i) => {
        const a = antes?.get(l.id), base = num(a), d = base === null ? null : num(l)! - base, mov = !por && a?.pos && l.pos ? a.pos - l.pos : 0, ab = aberta === l.id
        return (
          <article className="li" key={l.id} id={'rk-' + l.id}>
            <button className="ln" aria-expanded={ab} onClick={() => setAberta(ab ? null : l.id)}>
              <span className="pos">{i + 1}</span><span className="av"><img src={pose(l, i)} alt="" /></span>
              <span className="nm"><b>{l.nome}</b><span>{l.nota === null ? 'Sem nota geral' : nivel(l.nota).nome}</span></span>
              <span className="bar">{pilar ? <i style={{ width: l.p[pilar.k].valor + '%', background: pilar.cor }} /> : PILARES.map((p) => <i key={p.k} title={`${p.nome}: ${f1(l.p[p.k].ganho)} pontos`} style={{ width: l.p[p.k].ganho + '%', background: p.cor }} />)}</span>
              <span className="nt">{val(l)}</span>
              <span className={'dl' + (d !== null && d > 0 ? ' up' : '')}>{d === null ? (ant ? 'Sem base anterior' : 'Primeiro mês') : d === 0 ? 'Estável' : `${sinal(d)} ${pt(d)}`}{mov !== 0 && <><br />{mov > 0 ? 'subiu' : 'caiu'} {Math.abs(mov)} {Math.abs(mov) === 1 ? 'posição' : 'posições'}</>}</span>
              <span className="sv" />
            </button>
            {ab && <Detalhe l={l} a={a} linhas={linhas} regra={regra} fechado={fechado} />}
          </article>)
      })}
      {fora.map((l) => (
        <article className="li" key={l.id}><div className="ln">
          <span className="pos">–</span><span className="av"><img src={img('feliz')} alt="" /></span>
          <span className="nm"><b>{l.nome}</b><span>{l.nota === null ? 'Sem nota geral' : nivel(l.nota).nome}</span></span><span className="sn">{faltas(l, regra, por).join(' ')}</span>
          <span className="nt off">–</span><span className="dl">{por ? 'Sem medição' : 'Sem nota'}</span>
        </div></article>))}

      <div className="nv">{NIVEIS.map((n) => <div key={n.nome}><img src={img(n.img)} alt="" /><p><b>{n.nome}</b><span>{n.faixa}</span></p></div>)}</div>
      <Regras regra={regra} mudou={JSON.stringify(regra) !== JSON.stringify(salva)} gravando={gravando} aviso={aviso} onMudar={(r) => { setRegra(r); setAviso('') }} onSalvar={salvar} onDesfazer={() => setRegra(salva)} />
    </div>
  )
}

export function Detalhe({ l, a, linhas, regra, fechado }: { l: Linha; a?: Linha; linhas: Linha[]; regra: Regra; fechado: boolean }) {
  const passos = fechado ? [] : proximosPassos(l, linhas, regra)
  return (
    <div className="dt">
      <div>{PILARES.map((p) => { const x = l.p[p.k], antes = a?.p[p.k].valor; return (
        <div className="pl" key={p.k}>
          <span><b>{p.nome}</b> <small>{p.dica}</small></span><b>{x.pts === null ? 'sem amostra' : `${f1(x.ganho)} de ${f1(x.max)} pontos`}</b>
          <span className="bar"><i style={{ width: (x.pts ?? 0) + '%', background: p.cor }} /></span>
          <small>{x.valor === null ? `${x.n} ${p.unid[x.n === 1 ? 0 : 1]}, mínimo de ${regra.min[p.k]}` : `${f1(x.valor)}%, meta de ${f1(regra.meta[p.k])}%`}</small>
          <small>{antes !== undefined && antes !== null && `mês anterior: ${f1(antes)}%`}</small>
        </div>) })}</div>
      <div className="px">
        <h4>{fechado ? 'Mês encerrado' : 'Próximo passo'}</h4>
        {fechado ? <p>Os próximos passos aparecem no mês atual.</p>
          : l.nota === null ? <p>Faltam dados para fechar a nota geral. {faltas(l, regra, null).join(' ')}</p>
          : passos.length ? passos.map((s) => <p key={s.texto}>{s.texto}: <b>+{f1(s.ganho)} {f1(s.ganho) === '1' ? 'ponto' : 'pontos'}</b>{s.pos !== null && `, e a posição sobe para ${s.pos}º`}.</p>)
          : l.p.jornada.pts !== null && l.p.jornada.pts < 99.9 ? <p>Registrar a jornada todos os dias até o fim do mês.</p>
          : <p>Todas as metas medidas foram alcançadas. O passo agora é manter.</p>}
      </div>
    </div>
  )
}

function Regras({ regra, mudou, gravando, aviso, onMudar, onSalvar, onDesfazer }: { regra: Regra; mudou: boolean; gravando: boolean; aviso: string; onMudar: (r: Regra) => void; onSalvar: () => void; onDesfazer: () => void }) {
  const soma = PILARES.reduce((a, { k }) => a + regra.peso[k], 0)
  const campo = (c: 'peso' | 'meta' | 'min', k: Chave, rot: string, max: number) => (
    <input type="number" min={0} max={max} aria-label={rot} value={regra[c][k]} onChange={(e) => onMudar({ ...regra, [c]: { ...regra[c], [k]: Math.max(0, Math.min(max, +e.target.value || 0)) } })} />)
  return (
    <details>
      <summary>Regras da nota</summary>
      <p className="obs">Cada pilar vale 0 no piso (metade da meta) e 100 na meta. Entregas conta só tarefa avulsa: projetos, recorrentes e rotina ficam fora. Ao mudar um valor, o ranking recalcula na sua tela; os outros gestores só veem depois de salvar.</p>
      <div className="rg">
        <div className="vazio" /><small>Peso (%)</small><small>Meta (%)</small><small>Piso (%)</small><small>Amostra mínima</small>
        {PILARES.map((p) => [
          <div className="n" key={p.k}><b>{p.nome}</b><small>{p.dica}</small></div>,
          <div key={p.k + 'p'}>{campo('peso', p.k, 'Peso de ' + p.nome, 100)}</div>, <div key={p.k + 'm'}>{campo('meta', p.k, 'Meta de ' + p.nome, 100)}</div>,
          <span key={p.k + 's'}>{f1(regra.meta[p.k] / 2)}</span>, <div key={p.k + 'n'}>{campo('min', p.k, 'Amostra mínima de ' + p.nome, 9999)}</div>])}
        <div className="n"><b>Cobertura mínima</b><small>Quanto dos pesos precisa estar medido para a pessoa ter nota</small></div>
        <div><input type="number" min={0} max={100} aria-label="Cobertura mínima" value={regra.cobertura} onChange={(e) => onMudar({ ...regra, cobertura: Math.max(0, Math.min(100, +e.target.value || 0)) })} /></div>
      </div>
      <p className="obs">Soma dos pesos: {soma}.{soma !== 100 && ' A nota usa os pesos na proporção, mesmo sem somar 100.'}</p>
      <div className="acoes">
        <button className="salvar" disabled={!mudou || gravando} onClick={onSalvar}>{gravando ? 'Salvando…' : 'Salvar para todos'}</button>
        <button className="lk" disabled={!mudou} onClick={onDesfazer}>Desfazer</button>
        <button className="lk" onClick={() => onMudar(REGRA)}>Usar a regra sugerida</button>
        <span role="status">{aviso}</span>
      </div>
    </details>
  )
}
