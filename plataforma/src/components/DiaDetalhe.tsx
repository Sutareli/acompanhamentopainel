import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useChaveTodo } from '../lib/chaveTodo'
import { chk, fmtMin, fmtSec, hhmm } from '../lib/rules'
import { Chip, Empty, Msg } from './ui'

/**
 * Detalhe SOMENTE LEITURA de uma jornada (de qualquer usuário a que o RLS permita acesso).
 * Não cria nem altera registros: só consultas SELECT.
 */
export default function DiaDetalhe({ userId, date }: { userId: string; date: string }) {
  const [det, setDet] = useState<any>(null)
  const [err, setErr] = useState('')
  const unificado = useChaveTodo().ativo

  useEffect(() => {
    let off = false
    setDet(null); setErr('')
    ;(async () => {
      try {
        const rec = chk(await supabase.from('daily_records').select('*').eq('user_id', userId).eq('data', date).maybeSingle()) as any
        if (!rec) { if (!off) setDet({ none: true }); return }
        const b = await supabase.from('daily_blocks').select('*, daily_tasks(*)').eq('daily_record_id', rec.id).order('numero')
        if (!off) setDet({ rec, blocks: chk(b) })
      } catch (e: any) { if (!off) setErr(e.message) }
    })()
    return () => { off = true }
  }, [userId, date])

  if (err) return <Msg kind="erro">{err}</Msg>
  if (!det) return <p className="py-6 text-center text-sm text-slate-500">Carregando…</p>
  if (det.none) return <Empty>Sem registro nesta data.</Empty>

  if (unificado) {   // lista única: o dia sem a divisão em blocos
    const t = det.blocks.flatMap((b: any) => b.daily_tasks).sort((x: any, y: any) => Number(y.concluida) - Number(x.concluida) || String(x.concluida_em || '').localeCompare(String(y.concluida_em || '')) || x.ordem - y.ordem)
    if (!t.length) return <Empty>Nenhuma tarefa nesta data.</Empty>
    return (
      <div className="rounded-xl border border-slate-200 p-3 text-sm">
        <div className="mb-2"><Chip color="#4f46b5">{t.filter((x: any) => x.concluida).length}/{t.length} tarefas</Chip></div>
        <ul className="ml-1 space-y-0.5">{t.map((x: any) => <li key={x.id} className={x.concluida ? 'text-green-700' : 'text-slate-500'}>{x.concluida ? '✔' : '☐'} {x.descricao}{x.concluida && x.concluida_em ? ` (${hhmm(x.concluida_em)})` : ''}</li>)}</ul>
      </div>
    )
  }

  return (
    <div className="space-y-3 text-sm">
      {det.blocks.map((b: any) => {
        const t = [...b.daily_tasks].sort((x: any, y: any) => x.ordem - y.ordem)
        const el = b.acumulado_seg || 0 // tempo registrado por cronômetros antigos (não há mais cronômetro)
        return (
          <div key={b.id} className="rounded-xl border border-slate-200 p-3">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <b>{b.numero}. {b.nome}</b>
              <Chip color="#4f46b5">{t.filter((x: any) => x.concluida).length}/{t.length} tarefas</Chip>
              <span className="text-slate-500">{el > 0 ? `${fmtSec(el)} registrados · ` : ''}{fmtMin(b.duracao_planejada_min)} planejados</span>
            </div>
            <ul className="ml-1 space-y-0.5">
              {t.map((x: any) => <li key={x.id} className={x.concluida ? 'text-green-700' : 'text-slate-500'}>{x.concluida ? '✔' : '☐'} {x.descricao}{x.concluida && x.concluida_em ? ` (${hhmm(x.concluida_em)})` : ''}</li>)}
            </ul>
            {b.observacoes && <p className="mt-1"><b>Observações:</b> {b.observacoes}</p>}
          </div>
        )
      })}
      {det.rec.config?.origem === 'importacao_painel_antigo' && <p className="text-xs text-slate-500">Dia importado do painel antigo{det.rec.config.tempo_total_seg ? ` · tempo trabalhado original: ${fmtSec(det.rec.config.tempo_total_seg)} (não dividido por bloco)` : ''}.</p>}
    </div>
  )
}
