import { useEffect, useState } from 'react'

/** Velocímetro (arco de 240°) com zonas verde/âmbar/vermelha e ponteiro animado. Usado no Cockpit. */
export const COR_OK = '#34d399', COR_ATENCAO = '#fbbf24', COR_CRITICO = '#f87171', COR_SEM_DADO = '#64748b'

const C = 100, R = 78
const ponto = (t: number, r = R) => { const a = ((150 + 240 * t) * Math.PI) / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)] as const }
const arco = (t0: number, t1: number, r = R) => {
  const [x0, y0] = ponto(t0, r), [x1, y1] = ponto(t1, r)
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${(t1 - t0) * 240 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

/** Cor do valor: 'menor' = quanto menor melhor (perda de prazo); 'maior' = quanto maior melhor (uso, C-SAT). */
export function corFaixa(v: number | null, sentido: 'menor' | 'maior', bom: number, ruim: number) {
  if (v === null) return COR_SEM_DADO
  if (sentido === 'menor') return v <= bom ? COR_OK : v > ruim ? COR_CRITICO : COR_ATENCAO
  return v >= bom ? COR_OK : v < ruim ? COR_CRITICO : COR_ATENCAO
}

export function Gauge({ valor, rotulo, sub, sentido, bom, ruim, max = 100, grande = false, titulo }: {
  valor: number | null; rotulo: string; sub?: string; sentido: 'menor' | 'maior'; bom: number; ruim: number; max?: number; grande?: boolean; titulo?: string
}) {
  const [pronto, setPronto] = useState(false)
  useEffect(() => { const t = setTimeout(() => setPronto(true), 80); return () => clearTimeout(t) }, [])
  const cor = corFaixa(valor, sentido, bom, ruim)
  const t = valor === null ? 0 : Math.max(0, Math.min(1, valor / max))
  const b = Math.min(1, bom / max), r = Math.min(1, ruim / max)
  const zonas: [number, number, string][] = sentido === 'menor'
    ? [[0, b, COR_OK], [b, r, COR_ATENCAO], [r, 1, COR_CRITICO]]
    : [[0, r, COR_CRITICO], [r, b, COR_ATENCAO], [b, 1, COR_OK]]
  const graus = pronto ? -30 + 240 * t : -30   // ponteiro desenhado para a esquerda (180°); o 0 do arco fica a 150°, então gira -30° a +210°
  const ticks = Array.from({ length: 21 }, (_, i) => i / 20)
  return (
    <figure title={titulo} className={'m-0 flex flex-col items-center ' + (grande ? 'w-full' : 'w-full')} aria-label={`${rotulo}: ${valor === null ? 'sem dados' : valor + '%'}`}>
      <svg viewBox="0 0 200 168" className="w-full" role="img" aria-hidden>
        <circle cx={C} cy={C} r={R + 14} fill="#0b101c" stroke="#26304a" strokeWidth="1.5" />
        {zonas.map(([a, z, c], i) => <path key={i} d={arco(a, z)} stroke={c} strokeOpacity=".28" strokeWidth="9" fill="none" />)}
        {valor !== null && t > 0 && <path d={arco(0, t)} stroke={cor} strokeWidth="9" fill="none" strokeLinecap="butt" style={{ filter: `drop-shadow(0 0 4px ${cor}88)` }} />}
        {ticks.map((k, i) => { const [x0, y0] = ponto(k, R + 8), [x1, y1] = ponto(k, R + (i % 5 === 0 ? 13 : 10)); return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={i % 5 === 0 ? '#8a94ab' : '#3b4663'} strokeWidth={i % 5 === 0 ? 1.6 : 1} /> })}
        <text x={ponto(0, R - 16)[0]} y={ponto(0, R - 16)[1] + 10} textAnchor="middle" fontSize="9" fill="#8a94ab">0</text>
        <text x={ponto(1, R - 16)[0]} y={ponto(1, R - 16)[1] + 10} textAnchor="middle" fontSize="9" fill="#8a94ab">{max}</text>
        <g style={{ transform: `rotate(${graus}deg)`, transformOrigin: `${C}px ${C}px`, transition: 'transform 1.1s cubic-bezier(.2,.9,.25,1.05)' }} className="motion-reduce:!transition-none">
          <path d={`M${C} ${C - 3} L${C - R + 14} ${C} L${C} ${C + 3} Z`} fill={valor === null ? '#475569' : '#f1f5f9'} />
        </g>
        <circle cx={C} cy={C} r="7" fill="#1b2338" stroke="#8a94ab" strokeWidth="1.5" />
        <text x={C} y={C + 38} textAnchor="middle" fontSize={grande ? 25 : 23} fontWeight="700" fill={cor} style={{ fontVariantNumeric: 'tabular-nums' }}>{valor === null ? '—' : valor + '%'}</text>
      </svg>
      <figcaption className="-mt-3 text-center">
        <div className={'font-medium text-[#e6ebf5] ' + (grande ? 'text-sm' : 'text-xs')}>{rotulo}</div>
        {sub && <div className="text-[11px] text-[#8a94ab]">{sub}</div>}
      </figcaption>
    </figure>
  )
}

/** Luz de painel: acesa na cor do estado, com o valor ao lado. */
export function Luz({ rotulo, valor, estado, titulo }: { rotulo: string; valor: string; estado: 'ok' | 'atencao' | 'critico' | 'off'; titulo?: string }) {
  const c = estado === 'ok' ? COR_OK : estado === 'atencao' ? COR_ATENCAO : estado === 'critico' ? COR_CRITICO : '#334155'
  return (
    <div title={titulo} className="flex items-center gap-2 rounded-md border border-[#26304a] bg-[#0b101c] px-2.5 py-1.5">
      <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c, boxShadow: estado === 'off' ? 'none' : `0 0 8px 1px ${c}` }} />
      <span className="min-w-0 flex-1 truncate text-[11px] text-[#8a94ab]">{rotulo}</span>
      <b className="text-sm tabular-nums text-[#e6ebf5]">{valor}</b>
    </div>
  )
}
