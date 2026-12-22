import { ReactNode, useMemo, useState } from 'react'
import type { CsatRes, Resumo } from './Cockpit'
import { C, COR_ESTADO, Estado, estado, estadoQtd, fmtPct, LIMITES, LIMITES_QTD, montarAlertas, pct, Prioridade, ROTULO_ESTADO } from '../lib/cockpitUi'

const hm = (min: number | null) => (min === null || min === undefined ? 'Sem dados' : String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(Math.round(min % 60)).padStart(2, '0'))

/* ───────────── peças visuais ───────────── */
function Barra({ v, e, h = 6 }: { v: number | null; e: Estado; h?: number }) {
  return (
    <div className="w-full overflow-hidden rounded-full" style={{ height: h, background: '#E9ECF3' }} role="progressbar" aria-valuenow={v ?? undefined} aria-valuemin={0} aria-valuemax={100}>
      {v !== null && <div className="h-full rounded-full" style={{ width: Math.min(100, Math.max(0, v)) + '%', background: COR_ESTADO[e] }} />}
    </div>
  )
}
function Selo({ e, texto }: { e: Estado; texto?: string }) {
  const c = COR_ESTADO[e]
  return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color: c, background: c + '1A' }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />{texto ?? ROTULO_ESTADO[e]}</span>
}
function Icone({ d }: { d: string }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.roxo} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
}
const ICO = {
  uso: 'M3 12h4l3-8 4 16 3-8h4',
  prazo: 'M12 8v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z',
  tarefas: 'M5 12l4 4 10-10',
  csat: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
}
function Kpi({ icone, titulo, valor, estadoK, apoio, barra, dica }: { icone: string; titulo: string; valor: ReactNode; estadoK: Estado; apoio: string; barra: number | null; dica: string }) {
  return (
    <div className="rounded-xl border bg-white p-4" style={{ borderColor: C.borda }} title={dica}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium" style={{ color: C.navy }}><Icone d={icone} />{titulo}</div>
        <Selo e={estadoK} />
      </div>
      <div className="mt-3 text-3xl font-bold tabular-nums" style={{ color: estadoK === 'off' ? C.neutro : C.navy }}>{valor}</div>
      <div className="mb-3 mt-0.5 text-xs" style={{ color: C.neutro }}>{apoio}</div>
      <Barra v={barra} e={estadoK} />
    </div>
  )
}

/* ───────────── tabela de desempenho ───────────── */
type Linha = {
  r: Resumo; uso: number | null; perda: number | null; tar: number | null; fix: number | null; jorn: number | null; fora: number | null
  csatN: number; csat: number | null
}
type Col = 'nome' | 'clientes' | 'uso' | 'tar' | 'perda' | 'csat'

/** `individual`: uma pessoa escolhida no topo. O resumo já vem só com ela; a tabela da equipe dá lugar ao detalhe aberto. */
export default function CockpitGeral({ resumo, csat, individual = false }: { resumo: Resumo[]; csat: CsatRes | null; individual?: boolean }) {
  const [sel, setSel] = useState<string | null>(null)
  const [ord, setOrd] = useState<{ c: Col; asc: boolean }>({ c: 'nome', asc: true })

  const linhas: Linha[] = useMemo(() => resumo.map((r) => {
    const cc = (csat?.clientes || []).filter((x) => x.analista_id === r.id)
    const n = cc.reduce((a, x) => a + x.n, 0)
    return {
      r, uso: pct(r.dias_com_acesso, r.dias_uteis), perda: pct(r.ativ_perdidas, r.ativ_prazo), tar: pct(r.feitas, r.tarefas),
      fix: pct(r.fixas_feitas, r.fixas), jorn: pct(r.dias_com_jornada, r.dias_uteis), fora: pct(r.chamados_carteira_fora, r.chamados_carteira_periodo),
      csatN: n, csat: pct(cc.reduce((a, x) => a + x.prom, 0), n),
    }
  }), [resumo, csat])

  const s = (f: (r: Resumo) => number) => resumo.reduce((a, r) => a + f(r), 0)
  const uso = pct(s((r) => r.dias_com_acesso), s((r) => r.dias_uteis))
  const perda = pct(s((r) => r.ativ_perdidas), s((r) => r.ativ_prazo))
  const tarefas = pct(s((r) => r.feitas), s((r) => r.tarefas))
  const csatN = csat?.geral.n ?? 0
  const csatV = csat && csatN ? pct(csat.geral.prom, csatN) : null
  const vencidas = s((r) => r.ativ_perdidas)

  const alertas = useMemo(() => montarAlertas(linhas.map((l) => ({ ...l.r, csat_n: l.csatN, csat_v: l.csat }))), [linhas])

  const ordenadas = useMemo(() => {
    const val = (l: Linha): number | string | null => ({ nome: l.r.nome, clientes: l.r.clientes.length, uso: l.uso, tar: l.tar, perda: l.perda, csat: l.csat }[ord.c])
    return [...linhas].sort((a, b) => {
      const x = val(a), y = val(b)
      if (x === null && y === null) return 0
      if (x === null) return 1   // sem dados sempre no fim
      if (y === null) return -1
      const d = typeof x === 'string' ? x.localeCompare(String(y), 'pt-BR') : (x as number) - (y as number)
      return ord.asc ? d : -d
    })
  }, [linhas, ord])

  if (!resumo.length) return <div className="rounded-xl border bg-white p-6 text-sm" style={{ borderColor: C.borda, color: C.neutro }}>Nenhum analista ativo encontrado.</div>
  const atual = linhas.find((l) => l.r.id === sel) || null
  const th = (c: Col, l: string, alinhar = 'text-left') => (
    <th className={'px-3 py-2 font-medium ' + alinhar} aria-sort={ord.c === c ? (ord.asc ? 'ascending' : 'descending') : 'none'}>
      <button className="inline-flex items-center gap-1 hover:underline" onClick={() => setOrd((o) => ({ c, asc: o.c === c ? !o.asc : true }))}>{l}{ord.c === c && <span aria-hidden>{ord.asc ? '▲' : '▼'}</span>}</button>
    </th>
  )

  return (
    <div className="space-y-6">
      {/* Área 2 · indicadores gerais */}
      <section aria-label="Indicadores gerais" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icone={ICO.uso} titulo="Uso da ferramenta" valor={fmtPct(uso)} estadoK={estado(uso, LIMITES.uso)} barra={uso}
          apoio={`${s((r) => r.dias_com_acesso)} de ${s((r) => r.dias_uteis)} dias úteis com acesso`} dica="Dias úteis em que abriu a plataforma ÷ dias úteis do período" />
        <Kpi icone={ICO.prazo} titulo="Perda de prazo" valor={perda === null ? 'Sem dados' : vencidas} estadoK={estado(perda, LIMITES.perda)} barra={perda}
          apoio={perda === null ? 'Nenhuma atividade com data-alvo até hoje' : `atividades vencidas em aberto · ${perda}% de ${s((r) => r.ativ_prazo)} com prazo`} dica="Atividades com data-alvo vencida e ainda não concluídas ÷ atividades com data-alvo até hoje" />
        <Kpi icone={ICO.tarefas} titulo="Tarefas concluídas" valor={fmtPct(tarefas)} estadoK={estado(tarefas, LIMITES.tarefas)} barra={tarefas}
          apoio={`${s((r) => r.feitas)} de ${s((r) => r.tarefas)} tarefas do To do diário`} dica="Tarefas concluídas ÷ tarefas planejadas no To do diário" />
        <Kpi icone={ICO.csat} titulo={individual ? 'C-SAT da carteira' : 'C-SAT geral'} valor={csatV === null ? 'Sem respostas' : csatV + '%'} estadoK={estado(csatV, LIMITES.csat)} barra={csatV}
          apoio={csatN ? `${csatN} resposta${csatN > 1 ? 's' : ''} no período` : 'Nenhuma resposta no período'} dica="Respostas com nota 4 ou 5 ÷ total de respostas" />
      </section>

      {/* Área 3 · desempenho individual */}
      {individual ? <section aria-label="Detalhe da pessoa" className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: C.borda }}><Detalhe l={linhas[0]} /></section> : <section aria-label="Desempenho individual" className="rounded-xl border bg-white" style={{ borderColor: C.borda }}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4">
          <h2 className="text-base font-semibold" style={{ color: C.navy }}>Desempenho individual</h2>
          <span className="text-xs" style={{ color: C.neutro }}>{resumo.length} analista(s) · clique em uma linha para ver o detalhe</span>
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b text-xs" style={{ borderColor: C.borda, color: C.neutro }}>
              {th('nome', 'Analista')}{th('clientes', 'Clientes', 'text-right')}{th('uso', 'Uso da ferramenta')}{th('tar', 'Tarefas concluídas')}{th('perda', 'Perda de prazo')}{th('csat', 'C-SAT da carteira')}
            </tr></thead>
            <tbody>
              {ordenadas.map((l) => {
                const aberto = sel === l.r.id
                const cel = (v: number | null, e: Estado, extra?: string) => (
                  <td className="px-3 py-2.5"><div className="flex items-center gap-2"><span className="w-[4.5rem] font-semibold tabular-nums" style={{ color: COR_ESTADO[e] }}>{extra ?? fmtPct(v)}</span><div className="w-16 shrink-0 sm:w-24"><Barra v={v} e={e} h={5} /></div></div></td>
                )
                return (
                  <tr key={l.r.id} tabIndex={0} aria-expanded={aberto} onClick={() => setSel(aberto ? null : l.r.id)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(aberto ? null : l.r.id) } }}
                    className="cursor-pointer border-b outline-none hover:bg-[#F7F8FB] focus-visible:ring-2 focus-visible:ring-[#6554A4]" style={{ borderColor: C.borda, background: aberto ? '#F3F0FA' : undefined }}>
                    <td className="px-3 py-2.5 font-medium" style={{ color: C.navy }}>{l.r.nome}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums" style={{ color: l.r.clientes.length ? C.texto : C.neutro }}>{l.r.clientes.length || 'Sem carteira'}</td>
                    {cel(l.uso, estado(l.uso, LIMITES.uso))}
                    {cel(l.tar, estado(l.tar, LIMITES.tarefas))}
                    {cel(l.perda, estado(l.perda, LIMITES.perda), l.perda === null ? 'Sem dados' : `${l.r.ativ_perdidas} (${l.perda}%)`)}
                    {cel(l.csat, l.csatN ? estado(l.csat, LIMITES.csat) : 'off', l.csatN ? undefined : 'Sem respostas')}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {atual && <Detalhe l={atual} onFechar={() => setSel(null)} />}
      </section>}

      {/* Área 4 · pontos de atenção */}
      <section aria-label="Pontos de atenção" className="rounded-xl border bg-white p-4" style={{ borderColor: C.borda }}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold" style={{ color: C.navy }}>Pontos de atenção</h2>
          <span className="text-xs" style={{ color: C.neutro }}>{alertas.length ? alertas.length + ' ponto(s) no período selecionado' : ''}</span>
        </div>
        {!alertas.length ? <p className="mt-2 text-sm" style={{ color: C.ok }}>Nenhum ponto de atenção: todos os indicadores estão dentro do esperado.</p> : (
          <ul className="mt-2 divide-y" style={{ borderColor: C.borda }}>
            {alertas.map((a) => {
              const cor = a.prioridade === 'Alta' ? C.critico : a.prioridade === 'Média' ? C.atencao : C.neutro
              return (
                <li key={a.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5" style={{ borderColor: C.borda }}>
                  <span className="mt-0.5 w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium" style={{ color: cor, background: cor + '1A' }}>{a.prioridade}</span>
                  <div className="min-w-0 flex-1 basis-64 text-sm"><b style={{ color: C.navy }}>{a.tipo}</b> {!individual && <span style={{ color: C.neutro }}>· {a.quem}</span>}<div style={{ color: C.texto }}>{a.descricao}</div></div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed" style={{ color: C.neutro }}>
          Critérios (verde / âmbar / vermelho): uso ≥{LIMITES.uso.bom}% / ≥{LIMITES.uso.ruim}% · perda de prazo ≤{LIMITES.perda.bom}% / ≤{LIMITES.perda.ruim}% · tarefas ≥{LIMITES.tarefas.bom}% / ≥{LIMITES.tarefas.ruim}% · C-SAT ≥{LIMITES.csat.bom}% / ≥{LIMITES.csat.ruim}% · chamados fora do prazo ≤{LIMITES.chamadosFora.bom}% / ≤{LIMITES.chamadosFora.ruim}% · atividades em atraso: {LIMITES_QTD.atrasadas.atencao} = atenção, {LIMITES_QTD.atrasadas.critico}+ = crítico · melhorias atrasadas: {LIMITES_QTD.melhorias.atencao} = atenção, {LIMITES_QTD.melhorias.critico}+ = crítico.
          Prioridade alta = faixa crítica; média = faixa de atenção. Indicadores sem dados não geram alerta. Atividades em atraso, melhorias atrasadas e chamados abertos refletem a situação de hoje, independente do período.
        </p>
      </section>
    </div>
  )
}

/* ───────────── detalhe individual ───────────── */
function Detalhe({ l, onFechar }: { l: Linha; onFechar?: () => void }) {
  const { r } = l
  const Ind = ({ rotulo, valor, e, barra, apoio, dica }: { rotulo: string; valor: string; e: Estado; barra?: number | null; apoio?: string; dica?: string }) => (
    <div className="rounded-lg border p-3" style={{ borderColor: C.borda }} title={dica}>
      <div className="flex items-baseline justify-between gap-2"><span className="text-xs" style={{ color: C.neutro }}>{rotulo}</span><span className="text-lg font-bold tabular-nums" style={{ color: e === 'off' ? C.neutro : COR_ESTADO[e] }}>{valor}</span></div>
      {barra !== undefined && <div className="mt-2"><Barra v={barra} e={e} h={5} /></div>}
      {apoio && <div className="mt-1.5 text-[11px]" style={{ color: C.neutro }}>{apoio}</div>}
    </div>
  )
  const Grupo = ({ t, children }: { t: string; children: ReactNode }) => (
    <div><h4 className="mb-2 text-xs font-semibold" style={{ color: C.navy }}>{t}</h4><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{children}</div></div>
  )
  const eUso = estado(l.uso, LIMITES.uso), ePerda = estado(l.perda, LIMITES.perda), eCs = l.csatN ? estado(l.csat, LIMITES.csat) : 'off'
  return (
    <div className="space-y-4 border-t p-4" style={{ borderColor: C.borda, background: '#FAFAFD' }}>
      <div className="flex items-center justify-between gap-2">
        <div><h3 className="text-base font-semibold" style={{ color: C.navy }}>{r.nome}</h3>
          <p className="text-xs" style={{ color: C.neutro }}>{r.perfil} · {r.clientes.length ? r.clientes.length + ' cliente' + (r.clientes.length > 1 ? 's' : '') + ': ' + r.clientes.join(', ') : 'sem carteira cadastrada'}</p></div>
        {onFechar && <button className="rounded-lg border px-3 py-1 text-xs hover:bg-white" style={{ borderColor: C.borda, color: C.navy }} onClick={onFechar}>Fechar</button>}
      </div>
      {/* na visão de uma pessoa só, estes três já estão nos cartões do topo */}
      {onFechar && <Grupo t="Indicadores principais">
        <Ind rotulo="Uso da ferramenta" valor={fmtPct(l.uso)} e={eUso} barra={l.uso} apoio={`${r.dias_com_acesso} de ${r.dias_uteis} dias úteis`} dica="Dias úteis com acesso ÷ dias úteis" />
        <Ind rotulo="Perda de prazo" valor={l.perda === null ? 'Sem dados' : fmtPct(l.perda)} e={ePerda} barra={l.perda} apoio={`${r.ativ_perdidas} vencida(s) de ${r.ativ_prazo} com prazo`} dica="Atividades vencidas e não concluídas ÷ atividades com data-alvo até hoje" />
        <Ind rotulo="C-SAT da carteira" valor={l.csatN ? fmtPct(l.csat) : 'Sem respostas'} e={eCs} barra={l.csatN ? l.csat : null} apoio={l.csatN ? l.csatN + ' resposta(s)' : 'Nenhuma resposta no período'} />
      </Grupo>}
      <Grupo t="Indicadores operacionais">
        <Ind rotulo="Jornada registrada" valor={fmtPct(l.jorn)} e={estado(l.jorn, LIMITES.jornada)} barra={l.jorn} apoio={`${r.dias_com_jornada} de ${r.dias_uteis} dias úteis`} dica="Dias úteis em que montou o To do diário" />
        <Ind rotulo="Tarefas concluídas" valor={fmtPct(l.tar)} e={estado(l.tar, LIMITES.tarefas)} barra={l.tar} apoio={`${r.feitas} de ${r.tarefas}`} />
        <Ind rotulo="Fixas cumpridas" valor={fmtPct(l.fix)} e={estado(l.fix, LIMITES.fixas)} barra={l.fix} apoio={`${r.fixas_feitas} de ${r.fixas}`} />
        <Ind rotulo="Chamados fora do prazo" valor={fmtPct(l.fora)} e={estado(l.fora, LIMITES.chamadosFora)} barra={l.fora} apoio={`${r.chamados_carteira_fora} de ${r.chamados_carteira_periodo} chamados da carteira no período`} />
        <Ind rotulo="Atividades em atraso" valor={String(r.ativ_atrasadas_total)} e={estadoQtd(r.ativ_atrasadas_total, LIMITES_QTD.atrasadas)} apoio="Situação de hoje, independente do período" />
        <Ind rotulo="Melhorias atrasadas" valor={String(r.melhorias_atrasadas)} e={estadoQtd(r.melhorias_atrasadas, LIMITES_QTD.melhorias)} apoio={`${r.melhorias_abertas} aberta(s) · situação de hoje`} />
      </Grupo>
      <Grupo t="Indicadores complementares">
        <Ind rotulo="Primeiro acesso (média)" valor={hm(r.primeiro_acesso_min)} e="off" apoio="Só dias registrados pela plataforma" />
        <Ind rotulo="Primeiro check (média)" valor={hm(r.primeiro_check_min)} e="off" />
        <Ind rotulo="Blocos finalizados" valor={String(r.blocos_finalizados)} e="off" />
        <Ind rotulo="Chamados abertos" valor={String(r.chamados_carteira_abertos)} e="off" apoio="Da carteira, situação de hoje" />
      </Grupo>
    </div>
  )
}
