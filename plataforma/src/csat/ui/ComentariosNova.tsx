import { useMemo, useState } from 'react'
import type { Esc } from '../motor/valores'
import type { Calculada } from '../nativo/base'
import { aplicarFiltros, Filtros } from '../nativo/painel'
import { comentarios, FILTRO_COMENTARIOS_PADRAO, FiltroComentarios, TODAS } from '../nativo/comentarios'
import { dataDe } from '../motor/valores'

/** Explorar comentários nativo do C-SAT Rocco: os 60 mais recentes do recorte, filtráveis por categoria, sentimento e repetidos. */
const COR = { texto: '#1d2230', suave: '#6b7185', verm: '#C62828', verde: '#2E7D32', borda: '#e3e6ee' }
const dmy = (s: Esc) => { if (typeof s !== 'number') return ''; const d = dataDe(s); return String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') + '/' + d.y }
const corSent = (s: Esc) => (s === 'Positiva' ? COR.verde : s === 'Negativa' ? COR.verm : '#B45309')

export default function ComentariosNova({ base, calc, categorias, filtros, onVoltar }: { base: { linha: Record<string, Esc> }[]; calc: Calculada[]; categorias: { categoria: Esc }[]; filtros: Filtros; onVoltar?: () => void }) {
  const [F, setF] = useState<FiltroComentarios>(FILTRO_COMENTARIOS_PADRAO)
  const L = useMemo(() => aplicarFiltros(base, calc, filtros), [base, calc, filtros])
  const R = useMemo(() => comentarios(L, F), [L, F])
  const nomes = categorias.map((c) => String(c.categoria ?? '')).filter((x) => x !== '')
  const sel = 'rounded-md border border-violet-200 bg-white px-2 py-1 text-xs text-slate-800'
  return (
    <div className="space-y-4 p-4" style={{ color: COR.texto }}>
      <header>
        <h1 className="text-lg font-bold">Explorar comentários</h1>
        <p className="text-[12px]" style={{ color: COR.suave }}>Leia os comentários que sustentam cada categoria do Pareto. “Repetido” = mesmo usuário enviou o mesmo texto antes. Os filtros do recorte ficam em Painel.</p>
      </header>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-3" style={{ borderColor: COR.borda }}>
        <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">Categoria
          <select className={sel} value={F.categoria} onChange={(e) => setF({ ...F, categoria: e.target.value })}>{[TODAS, ...nomes].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">Sentimento da nota
          <select className={sel} value={F.sentimento} onChange={(e) => setF({ ...F, sentimento: e.target.value })}>{['(Todos)', 'Positiva', 'Neutra', 'Negativa'].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">Incluir comentários repetidos?
          <select className={sel} value={F.repetidos} onChange={(e) => setF({ ...F, repetidos: e.target.value as 'Sim' | 'Não' })}><option>Não</option><option>Sim</option></select></label>
        <p className="ml-auto text-[12px]" style={{ color: COR.suave }}>{R.total.toLocaleString('pt-BR')} comentário(s) no recorte{R.total > R.itens.length ? ` · mostrando os ${R.itens.length} mais recentes` : ''}</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-white" style={{ borderColor: COR.borda }}>
        {R.itens.length === 0 ? <p className="p-4 text-[12px] text-slate-500">Nenhum comentário com esses filtros.</p> : (
          <table className="w-full border-collapse text-[12px]">
            <thead><tr className="border-b border-violet-100 bg-violet-50/60 text-left text-[11px] font-bold text-slate-600">{['#', 'Data', 'Matrícula', 'Respondente', 'Nota', 'Sentimento', 'Site', 'Operação', 'Categoria', 'Comentário', 'Leitura nota × comentário', 'Classif.'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5">{h}</th>)}</tr></thead>
            <tbody>{R.itens.map((c) => (
              <tr key={c.ordem} className="border-b border-slate-100 align-top last:border-0">
                <td className="px-2 py-1.5 text-slate-500">{c.ordem}</td><td className="whitespace-nowrap px-2 py-1.5">{dmy(c.data)}</td><td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{c.matricula}</td><td className="whitespace-nowrap px-2 py-1.5">{c.nome}</td><td className="px-2 py-1.5 text-center font-bold">{String(c.nota)}</td>
                <td className="px-2 py-1.5 font-semibold" style={{ color: corSent(c.sentimento) }}>{String(c.sentimento)}</td><td className="px-2 py-1.5">{String(c.site)}</td><td className="px-2 py-1.5">{String(c.operacao)}</td><td className="px-2 py-1.5">{String(c.categoria)}</td>
                <td className="min-w-[320px] px-2 py-1.5">{c.comentario}</td><td className="px-2 py-1.5">{String(c.leitura)}</td><td className="px-2 py-1.5"><span className={'rounded-full px-2 py-0.5 text-[10px] font-bold ' + (c.classif === 'Manual' ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-600')}>{c.classif}</span></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      {onVoltar && <p className="text-[11px] text-slate-500">Versão nova dos Comentários: confira com “✓ Conferir cálculo novo”. <button className="underline" onClick={onVoltar}>Voltar aos Comentários atuais</button></p>}
    </div>
  )
}
