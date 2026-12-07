import { ReactNode } from 'react'

// Perfil executivo: superfícies brancas com filete fino, um único tom de ação (índigo da marca) e cor só onde informa.
export const inp = 'campo w-full rounded-lg border border-[#d9dce5] bg-white px-3 py-2 text-sm text-ink shadow-[0_1px_0_rgba(16,24,40,0.02)] placeholder:text-slate-400 focus:border-turq focus:outline-none focus:ring-[3px] focus:ring-turq/15 disabled:bg-slate-50 disabled:text-slate-500'
const btn = 'botao inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium disabled:pointer-events-none disabled:opacity-50 '
export const btnP = btn + 'bg-turq text-white shadow-[0_1px_2px_rgba(38,41,79,0.25),inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[#443dab]'
export const btnS = btn + 'bg-navy text-white shadow-[0_1px_2px_rgba(38,41,79,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-[#1f2244]'
export const btnG = btn + 'border border-[#d9dce5] bg-white text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#c8ccd8] hover:bg-[#f8f9fb] hover:text-ink'
export const btnD = btn + 'bg-red-600 text-white shadow-[0_1px_2px_rgba(127,29,29,0.3)] hover:bg-red-700'
export const btnSm = '!px-3 !py-1.5 !text-xs'

export function Card({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return <div id={id} className={'cartao rounded-xl border border-[#e4e7ee] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ' + className}>{children}</div>
}
export function Chip({ children, color }: { children: ReactNode; color: string }) {
  // etiqueta discreta: fundo tingido + texto no mesmo tom (escurecido para manter o contraste)
  return <span style={{ background: `color-mix(in srgb, ${color} 11%, white)`, color: `color-mix(in srgb, ${color} 78%, #111827)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 22%, white)` }} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold leading-4">{children}</span>
}
export function Bar({ pct, color = '#4f46b5' }: { pct: number; color?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#eceef3]">
      <div className="barra-progresso h-full w-full rounded-full" style={{ transform: `scaleX(${Math.max(0, Math.min(100, pct)) / 100})`, background: color }} />
    </div>
  )
}
export function StackBar({ parts }: { parts: { v: number; c: string }[] }) {
  const t = parts.reduce((a, p) => a + p.v, 0) || 1
  return (
    <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-[#eceef3]">
      {parts.map((p, i) => <div key={i} style={{ width: (p.v / t) * 100 + '%', background: p.c }} />)}
    </div>
  )
}
export function Msg({ kind, children }: { kind: 'erro' | 'ok' | 'aviso'; children: ReactNode }) {
  const c = kind === 'erro' ? 'bg-[#fef4f4] text-red-800 border-red-200/80 before:bg-red-500' : kind === 'ok' ? 'bg-[#f2faf5] text-emerald-800 border-emerald-200/80 before:bg-emerald-500' : 'bg-[#fffaf0] text-amber-900 border-amber-200/80 before:bg-amber-500'
  return <div role={kind === 'erro' ? 'alert' : 'status'} className={'aviso relative mb-3 overflow-hidden rounded-lg border py-2.5 pl-4 pr-4 text-sm before:absolute before:inset-y-0 before:left-0 before:w-[3px] ' + c}>{children}</div>
}
export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={'block text-sm ' + className}><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{label}</span>{children}</label>
}
export function Kpi({ label, value, sub, color = '#1d2230', pct }: { label: string; value: ReactNode; sub?: string; icon?: string; color?: string; pct?: number }) {
  return (
    <Card className="kpi !p-4">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color === '#1d2230' ? '#9aa1b5' : color }} />
        <span className="truncate">{label}</span>
      </div>
      {/* número em tinta escura: a cor fica só no marcador (alerta em vermelho continua vermelho) */}
      <div className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: /^#(dc2626|ef4444|b91c1c)$/i.test(color) ? color : '#1d2230' }}>{value}</div>
      {pct !== undefined && <div className="mt-3"><Bar pct={pct} color={color} /></div>}
      {sub && <div className="mt-2 text-xs text-slate-500">{sub}</div>}
    </Card>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-[#d9dce5] bg-[#fafbfc] p-5 text-center text-sm text-slate-500">{children}</p>
}
export function Modal({ title, onClose, children, wide, xl }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; xl?: boolean }) {
  return (
    <div className="janela-fundo fixed inset-0 z-50 flex items-end justify-center bg-[#101325]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={'janela max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 shadow-[0_24px_48px_-12px_rgba(16,19,37,0.35)] ring-1 ring-black/5 sm:rounded-2xl ' + (xl ? 'sm:max-w-6xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-xl')}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold tracking-tight text-ink">{title}</h3>
          <button onClick={onClose} className="botao -mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fechar">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function HBars({ rows, empty = 'Sem registros.' }: { rows: { label: string; value: number; color?: string }[]; empty?: string }) {
  if (!rows.length || rows.every((r) => r.value === 0)) return <Empty>{empty}</Empty>
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-sm">
          <span className="w-28 shrink-0 truncate text-slate-600 sm:w-36" title={r.label}>{r.label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#eceef3]"><div className="barra-progresso h-2 w-full rounded-full" style={{ transform: `scaleX(${r.value / max})`, background: r.color || '#4f46b5' }} /></div>
          <b className="w-9 text-right font-semibold tabular-nums text-ink">{r.value}</b>
        </div>
      ))}
    </div>
  )
}
export function VBars({ rows, unit = '' }: { rows: { label: string; value: number | null; color?: string; title?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0))
  return (
    <div className="flex h-44 items-end gap-1 overflow-x-auto pt-4">
      {rows.map((r, i) => (
        <div key={i} title={r.title || r.label} className="flex h-full min-w-[22px] flex-1 flex-col items-center justify-end text-[10px] text-slate-500">
          <span>{r.value === null ? '—' : r.value + unit}</span>
          <div className="w-full rounded-t-[3px]" style={{ height: r.value === null ? '2px' : Math.max(3, (r.value / max) * 100) + '%', background: r.value === null ? '#e2e8f0' : r.color || '#4f46b5' }} />
          <span className="mt-1 whitespace-nowrap">{r.label}</span>
        </div>
      ))}
    </div>
  )
}
