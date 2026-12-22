import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { todayStr } from '../lib/rules'
import { Msg } from '../components/ui'
import { useAuth } from '../auth/AuthContext'
import { calcular, Chave, faltas, lerRegra, Linha, Medida, meses, mesAnterior, nivel, NIVEIS, nomeMes, Regra } from '../ranking/regra'
import { cap, Detalhe, img, pt, sinal } from './CockpitRanking'
import '../ranking/ranking.css'

type Lado = { tem_carteira: boolean; medidas: Record<Chave, Medida>; pos: number | null; com_nota?: number }
type Resposta = { regra: unknown; atual: Lado; anterior: Lado | null }

/** Ranking do próprio analista. O banco só devolve a linha dele: nenhum nome, nota ou resultado de colega chega ao navegador. */
export default function MeuRanking() {
  const { profile } = useAuth()
  const id = profile!.id, nome = profile!.nome, hoje = todayStr()
  const lista = useMemo(() => meses(hoje), [hoje])
  const [mes, setMes] = useState(lista[lista.length - 1])
  const [dados, setDados] = useState<{ mes: string; r: Resposta } | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    let vivo = true
    supabase.rpc('meu_ranking', { p_mes: mes + '-01', p_id: id }).then(({ data, error }) => {
      if (!vivo) return
      if (error) { setDados(null); setErro(error.message) } else { setDados({ mes, r: data as Resposta }); setErro('') }
    })
    return () => { vivo = false }
  }, [mes, id])

  const topo = (
    <div className="cab">
      <div><h2 className="t">Meu ranking</h2><p>Fechamento por mês. Só você e a gestão veem esta pontuação.</p></div>
      <div className="seg" role="group" aria-label="Mês">{lista.map((m) => <button key={m} aria-pressed={m === mes} onClick={() => setMes(m)}>{cap(nomeMes(m))}</button>)}</div>
    </div>
  )
  if (!dados || dados.mes !== mes) return <div className="rk">{topo}{erro ? <Msg kind="erro">{erro}</Msg> : <p>Carregando…</p>}</div>

  const regra: Regra = lerRegra(dados.r.regra), { atual, anterior } = dados.r
  // a posição vem do banco; aqui a conta é só da própria pessoa, então a posição calculada não vale
  const linha = (x: Lado): Linha => ({ ...calcular([{ id, nome, temCarteira: x.tem_carteira, m: x.medidas }], regra)[0], pos: null })
  const eu = linha(atual), antes = anterior ? linha(anterior) : undefined
  const nota = eu.nota === null ? null : Math.round(eu.nota), dif = nota !== null && antes && antes.nota !== null ? nota - Math.round(antes.nota) : null
  const temNota = nota !== null && atual.pos !== null, total = atual.com_nota ?? 0
  const mov = temNota && anterior?.pos ? anterior.pos - atual.pos! : null

  return (
    <div className="rk">
      {topo}
      <section className="hero eu">
        <img className="ondas" src={img('ondas')} alt="" />
        <div className="txt">
          <h3>{temNota ? `Você está em ${atual.pos}º lugar` : 'Você ainda não tem nota'}</h3>
          <p>{temNota ? `${nivel(eu.nota!).nome} em ${nomeMes(mes)}, entre ${total} ${total === 1 ? 'analista' : 'analistas'} com nota.` : `${cap(nomeMes(mes))}: ${faltas(eu, regra, null).join(' ')}`}</p>
          {temNota && <div className="kp">
            <div><b>{nota}</b><span>{pt(nota!)} de 100</span></div>
            {dif !== null && <div><b>{dif === 0 ? 'Igual' : sinal(dif)}</b><span>na nota, sobre o mês anterior</span></div>}
            {mov !== null && <div><b>{mov === 0 ? 'Igual' : sinal(mov)}</b><span>na posição, sobre o mês anterior</span></div>}
          </div>}
          <img src={img('logo')} alt="AlmavivA Experience, Projetos Estratégicos" />
        </div>
        <img className="rocco" src={img(temNota ? (atual.pos === 1 ? 'trofeu' : nivel(eu.nota!).img) : 'feliz')} alt="" />
      </section>
      <div className="cab"><div><h2 className="t">De onde vem a sua nota</h2><p>Cada pilar vale 0 no piso (metade da meta) e o máximo de pontos na meta.</p></div></div>
      <article className="li eu"><Detalhe l={eu} a={antes} linhas={[]} regra={regra} fechado={mes < hoje.slice(0, 7)} /></article>
      <div className="nv">{NIVEIS.map((n) => <div key={n.nome}><img src={img(n.img)} alt="" /><p><b>{n.nome}</b><span>{n.faixa}</span></p></div>)}</div>
    </div>
  )
}
