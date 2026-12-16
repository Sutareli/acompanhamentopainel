import { supabase } from './supabase'
import { DEFAULT_BLOCKS } from './rules'
import { loadSettings } from './settings'

/**
 * Garante que existe o registro do dia (daily_records + 5 blocos + tarefas).
 * Se houver um dia anterior, copia nomes, durações e tarefas "todo dia" dele (sem marcações; as "só hoje" e as de dias da semana ficam de fora);
 * caso contrário (primeiro acesso de um usuário novo) cria os 5 blocos SEM atividades: cada pessoa monta a própria lista.
 * Nunca sobrescreve um dia existente.
 */
export async function ensureDay(uid: string, date: string) {
  const sel = () => supabase.from('daily_records').select('*').eq('user_id', uid).eq('data', date).maybeSingle()
  const cur = await sel()
  if (cur.error) throw new Error(cur.error.message)
  if (cur.data) {
    // Auto-reparo: se a criação do dia foi interrompida entre o registro e os blocos (queda de conexão, aba fechada), o dia ficaria
    // sem blocos para sempre e a pessoa não conseguiria cadastrar atividades. Nesse caso monta os blocos agora.
    const nb = await supabase.from('daily_blocks').select('id', { count: 'exact', head: true }).eq('daily_record_id', cur.data.id)
    if (!nb.error && (nb.count ?? 0) === 0) { try { await montarBlocos(uid, date, cur.data.id) } catch { /* outra aba pode ter montado no mesmo instante (blocos são únicos por dia) */ } }
    return cur.data
  }

  const config = await loadSettings(uid)
  const ins = await supabase.from('daily_records').insert({ user_id: uid, data: date, config }).select().single()
  if (ins.error) {
    const again = await sel() // outra aba pode ter criado o dia no mesmo instante
    if (again.data) return again.data
    throw new Error(ins.error.message)
  }
  await montarBlocos(uid, date, ins.data.id)
  return ins.data
}

/** Cria os 5 blocos (e as tarefas "todo dia") do registro do dia, a partir do dia anterior mais recente que tenha tarefas. */
async function montarBlocos(uid: string, date: string, recordId: string) {
  let tpl: { numero: number; nome: string; min: number; tasks: { descricao: string; grupo?: string | null }[] }[] =
    DEFAULT_BLOCKS.map((b, i) => ({ numero: i + 1, nome: b.nome, min: b.min, tasks: [] }))

  // Copia a estrutura do dia anterior MAIS RECENTE QUE TENHA TAREFAS (se o usuário apagou a lista de um dia, o próximo não nasce vazio).
  const prevs = await supabase.from('daily_records').select('id').eq('user_id', uid).lt('data', date).order('data', { ascending: false }).limit(10)
  for (const prev of prevs.data || []) {
    const pb = await supabase.from('daily_blocks')
      .select('numero,nome,duracao_planejada_min,daily_tasks(descricao,grupo,ordem,idea_id,futura_id,fixa_id,pontual,recorrente_id)')
      .eq('daily_record_id', prev.id).order('numero')
    if (pb.data && pb.data.length === 5) {
      const cand = pb.data.map((b: any) => ({
        numero: b.numero, nome: b.nome, min: b.duracao_planejada_min,
        tasks: [...b.daily_tasks].sort((x: any, y: any) => x.ordem - y.ordem).filter((t: any) => !t.idea_id && !t.futura_id && !t.fixa_id && !t.pontual && !t.recorrente_id)   // "só hoje" e as de dias da semana não passam para o dia seguinte
          .map((t: any) => ({ descricao: t.descricao, grupo: t.grupo })),
      }))
      if (cand.some((b) => b.tasks.length > 0)) { tpl = cand; break }
    }
  }

  const rb = await supabase.from('daily_blocks')
    .insert(tpl.map((b) => ({ user_id: uid, daily_record_id: recordId, numero: b.numero, nome: b.nome, duracao_planejada_min: b.min })))
    .select('id,numero')
  if (rb.error) throw new Error(rb.error.message)
  const rows = tpl.flatMap((b) => {
    const id = rb.data.find((x: any) => x.numero === b.numero)!.id
    return b.tasks.map((t, i) => ({ user_id: uid, block_id: id, descricao: t.descricao, grupo: t.grupo || null, ordem: i }))
  })
  if (rows.length) {
    const rt = await supabase.from('daily_tasks').insert(rows)
    if (rt.error) throw new Error(rt.error.message)
  }
}
