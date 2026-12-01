/**
 * Paleta e critérios de classificação da Visão geral do Cockpit.
 * Os limites abaixo são os mesmos que já existiam no Cockpit (não foram criados novos);
 * ficam aqui, num só lugar, para ajustar sem mexer nas telas.
 */
export const C = {
  navy: '#263653', roxo: '#6554A4', fundo: '#F1F3F7', card: '#FFFFFF', borda: '#E4E8F0',
  ok: '#219B62', atencao: '#E5A43B', critico: '#D94B4B', neutro: '#8C96A8', texto: '#3B4559',
}
export type Estado = 'ok' | 'atencao' | 'critico' | 'off'
export const COR_ESTADO: Record<Estado, string> = { ok: C.ok, atencao: C.atencao, critico: C.critico, off: C.neutro }
export const ROTULO_ESTADO: Record<Estado, string> = { ok: 'Dentro do esperado', atencao: 'Atenção', critico: 'Crítico', off: 'Sem dados' }

type Regra = { sentido: 'maior' | 'menor'; bom: number; ruim: number }
export const LIMITES = {
  uso: { sentido: 'maior', bom: 90, ruim: 70 },
  perda: { sentido: 'menor', bom: 5, ruim: 15 },
  tarefas: { sentido: 'maior', bom: 80, ruim: 60 },
  fixas: { sentido: 'maior', bom: 90, ruim: 70 },
  jornada: { sentido: 'maior', bom: 90, ruim: 70 },
  csat: { sentido: 'maior', bom: 80, ruim: 60 },
  chamadosFora: { sentido: 'menor', bom: 15, ruim: 30 },
} satisfies Record<string, Regra>
/** contagens: a partir de `atencao` vira âmbar, a partir de `critico` vermelho */
export const LIMITES_QTD = { atrasadas: { atencao: 1, critico: 3 }, melhorias: { atencao: 1, critico: 2 } }

/** null = sem dados (nunca confundir com zero) */
export function estado(v: number | null, r: Regra): Estado {
  if (v === null || v === undefined) return 'off'
  if (r.sentido === 'maior') return v >= r.bom ? 'ok' : v < r.ruim ? 'critico' : 'atencao'
  return v <= r.bom ? 'ok' : v > r.ruim ? 'critico' : 'atencao'
}
export function estadoQtd(n: number, r: { atencao: number; critico: number }): Estado {
  return n >= r.critico ? 'critico' : n >= r.atencao ? 'atencao' : 'ok'
}
export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null)
export const fmtPct = (v: number | null, vazio = 'Sem dados') => (v === null ? vazio : v + '%')

/* ───────────── Pontos de atenção ───────────── */
export type Prioridade = 'Alta' | 'Média' | 'Informativa'
export type Alerta = { id: string; tipo: string; quem: string; descricao: string; prioridade: Prioridade }
const peso: Record<Prioridade, number> = { Alta: 0, Média: 1, Informativa: 2 }

export type DadosAlerta = {
  id: string; nome: string; dias_uteis: number; dias_com_acesso: number; tarefas: number; feitas: number
  ativ_prazo: number; ativ_perdidas: number; ativ_atrasadas_total: number; melhorias_atrasadas: number
  chamados_carteira_periodo: number; chamados_carteira_fora: number; clientes: string[]
  csat_n: number; csat_v: number | null
}
export function montarAlertas(lista: DadosAlerta[]): Alerta[] {
  const out: Alerta[] = []
  const add = (r: DadosAlerta, tipo: string, e: Estado, descricao: string) => {
    if (e === 'ok' || e === 'off') return
    out.push({ id: r.id + tipo, tipo, quem: r.nome, descricao, prioridade: e === 'critico' ? 'Alta' : 'Média' })
  }
  for (const r of lista) {
    const uso = pct(r.dias_com_acesso, r.dias_uteis), perda = pct(r.ativ_perdidas, r.ativ_prazo)
    const tar = pct(r.feitas, r.tarefas), fora = pct(r.chamados_carteira_fora, r.chamados_carteira_periodo)
    add(r, 'Baixo uso da ferramenta', estado(uso, LIMITES.uso), `Acessou em ${r.dias_com_acesso} de ${r.dias_uteis} dias úteis (${uso}%).`)
    add(r, 'Atividades vencidas em aberto', estado(perda, LIMITES.perda), `${r.ativ_perdidas} de ${r.ativ_prazo} atividades com prazo vencido e não concluídas (${perda}%).`)
    add(r, 'Atividades em atraso hoje', estadoQtd(r.ativ_atrasadas_total, LIMITES_QTD.atrasadas), `${r.ativ_atrasadas_total} atividade(s) em atraso hoje, independente do período.`)
    add(r, 'Baixa conclusão de tarefas', estado(tar, LIMITES.tarefas), `${r.feitas} de ${r.tarefas} tarefas do To do diário concluídas (${tar}%).`)
    add(r, 'Chamados fora do prazo', estado(fora, LIMITES.chamadosFora), `${r.chamados_carteira_fora} de ${r.chamados_carteira_periodo} chamados da carteira fora do prazo (${fora}%).`)
    add(r, 'Melhorias atrasadas', estadoQtd(r.melhorias_atrasadas, LIMITES_QTD.melhorias), `${r.melhorias_atrasadas} melhoria(s) atrasada(s) hoje.`)
    add(r, 'C-SAT da carteira', r.csat_n ? estado(r.csat_v, LIMITES.csat) : 'off', `C-SAT de ${r.csat_v}% em ${r.csat_n} resposta(s).`)
    if (!r.clientes.length) out.push({ id: r.id + 'carteira', tipo: 'Carteira não cadastrada', quem: r.nome, descricao: 'Sem clientes na carteira: C-SAT e chamados não podem ser acompanhados.', prioridade: 'Informativa' })
  }
  return out.sort((a, b) => peso[a.prioridade] - peso[b.prioridade] || a.quem.localeCompare(b.quem, 'pt-BR'))
}
