import { useEffect, useRef, useState } from 'react'
import { Barra, pareto } from '../lib/chamados'

export function quebra(t: string, max = 13, linhas = 3): string[] {
  const out: string[] = []; let cur = ''
  for (let w of t.replace(/\//g, '/ ').split(/\s+/)) {
    if (w.length > max) w = w.slice(0, max - 1) + '…'
    if ((cur + ' ' + w).trim().length > max && cur) { out.push(cur); cur = w } else cur = (cur + ' ' + w).trim()
  }
  if (cur) out.push(cur)
  if (out.length > linhas) { out.length = linhas; out[linhas - 1] = out[linhas - 1].slice(0, max - 1) + '…' }
  return out
}

/** Texto de percentual: uma casa decimal quando < 10%, senão inteiro. */
export const fmtPct = (v: number) => (v >= 10 || v === 0 ? v.toFixed(0) : v.toFixed(1).replace('.', ',')) + '%'

/** Gráfico de Pareto: barras (% do total, ordem decrescente) + linha de % acumulado + referência de 80%, na mesma escala 0–100%. Barras clicáveis. */
export default function ParetoChart({ barras, titulo, selecionado, onSelect, destaque = [] }: {
  barras: Barra[]; titulo: string; selecionado?: string | null; onSelect?: (nome: string | null) => void; destaque?: string[]
}) {
  const d = pareto(barras)
  const total = barras.reduce((a, b) => a + b.qtd, 0)
  const ref = useRef<HTMLDivElement>(null); const [w, setW] = useState(600)
  useEffect(() => {   // largura real do contêiner: as barras se distribuem nela (sem escalar o texto)
    const el = ref.current; if (!el) return
    const f = () => setW(el.clientWidth || 600); f()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect()
  }, [])
  if (!d.length) return <p className="py-10 text-center text-sm text-slate-500">Sem dados para este filtro.</p>
  const L = 40, R = 44, T = 28, B = 62
  const H = d.length <= 6 ? 270 : 220
  const slot = Math.max(62, (w - L - R) / d.length)       // ocupa toda a largura do cartão
  const bw = Math.round(Math.min(120, Math.max(30, slot * 0.46)))
  const maxChar = Math.max(12, Math.floor(slot / 7.5))
  const W = L + R + slot * d.length
  const yp = (p: number) => T + H - (p / 100) * H
  const cx = (i: number) => L + slot * i + slot / 2
  const pts = d.map((x, i) => `${cx(i)},${yp(x.acum)}`).join(' ')
  // rótulo da barra: dentro dela (branco) quando cabe; senão logo acima — assim não briga com o ponto da linha acumulada
  const fsBar = d.length <= 6 ? 14 : 11
  const hBar = (p: number) => (p / 100) * H
  const dentro = (p: number) => hBar(p) >= fsBar + 14
  const yRotBar = (p: number) => (dentro(p) ? T + H - hBar(p) + fsBar + 5 : T + H - hBar(p) - 5)
  const ativo = (n: string) => (selecionado ? selecionado.toLowerCase() === n.toLowerCase() : destaque.length ? destaque.includes(n.toLowerCase()) : true)
  return (
    <div ref={ref} className="overflow-x-auto" role="group" aria-label={titulo}>
      <svg viewBox={`0 0 ${W} ${T + H + B}`} width={W} height={T + H + B} style={{ minWidth: W }} className="block" role="img" aria-label={`${titulo}: ${d.map((x) => `${x.nome} ${fmtPct(x.pct)}`).join(', ')}`}>
        {[0, 1, 2, 3, 4].map((g) => (
          <g key={g}><line x1={L} x2={W - R} y1={yp(g * 25)} y2={yp(g * 25)} stroke="#e2e8f0" /><text x={L - 6} y={yp(g * 25) + 3} textAnchor="end" fontSize="10" fill="#64748b">{g * 25}%</text></g>
        ))}
        <line x1={L} x2={W - R} y1={yp(80)} y2={yp(80)} stroke="#f59e0b" strokeDasharray="4 3" />
        <text x={W - R - 2} y={yp(80) - 3} textAnchor="end" fontSize="9" fill="#b45309">80%</text>
        {d.map((x, i) => {
          const a = ativo(x.nome), h = (x.pct / 100) * H, sel = selecionado?.toLowerCase() === x.nome.toLowerCase()
          return (
            <g key={x.nome} style={{ cursor: onSelect ? 'pointer' : 'default' }}
              role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-pressed={onSelect ? sel : undefined}
              aria-label={`${x.nome}: ${fmtPct(x.pct)} do total (${x.qtd}), acumulado ${x.acum.toFixed(0)}%`}
              onMouseDown={(e) => e.preventDefault()} onClick={onSelect ? () => onSelect(sel ? null : x.nome) : undefined}
              onKeyDown={onSelect ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(sel ? null : x.nome)) : undefined}>
              <rect x={cx(i) - slot / 2} y={T} width={slot} height={H + B} fill="transparent" />
              <rect x={cx(i) - bw / 2} y={T + H - h} width={bw} height={h} rx={6} fill={sel ? '#26294f' : '#4f46b5'} opacity={a ? 1 : 0.35} />
              <text x={cx(i)} y={yRotBar(x.pct)} textAnchor="middle" fontSize={fsBar} fontWeight="700" fill={dentro(x.pct) ? '#fff' : '#26294f'} opacity={dentro(x.pct) && !a ? 0.85 : 1}>{fmtPct(x.pct)}</text>
              <text textAnchor="middle" fontSize={d.length <= 6 ? 12 : 10} fill="#334155" fontWeight={sel ? 700 : 400}>
                {quebra(x.nome, maxChar).map((l, j) => <tspan key={j} x={cx(i)} y={T + H + 16 + j * 13}>{l}</tspan>)}
              </text>
              <title>{`${x.nome}: ${x.pct.toFixed(1)}% do total (${x.qtd} de ${total}) · acumulado ${x.acum.toFixed(1)}%`}</title>
            </g>
          )
        })}
        <polyline points={pts} fill="none" stroke="#26294f" strokeWidth="2" />
        {d.map((x, i) => {
          const y = yp(x.acum)
          // acumulado igual ao da própria barra (1ª barra): o número já aparece na barra, não repete
          const repetido = Math.abs(x.acum - x.pct) < 0.5
          const mostra = !repetido && (i === d.length - 1 || d.length <= 8 || i % 3 === 0)
          // se o rótulo ficaria em cima do rótulo da barra (barra baixa, rótulo acima dela), vai para o lado do ponto
          const choca = !dentro(x.pct) && Math.abs((y - 8) - yRotBar(x.pct)) < 16
          return (
            <g key={'p' + x.nome}>
              <circle cx={cx(i)} cy={y} r="3.5" fill="#fff" stroke="#26294f" strokeWidth="2" />
              {mostra && <text x={choca ? cx(i) + 8 : cx(i)} y={choca ? y + 3 : y - 8} textAnchor={choca ? 'start' : 'middle'} fontSize="10" fontWeight="600" fill="#26294f" stroke="#fff" strokeWidth="3" paintOrder="stroke">{x.acum.toFixed(0)}%</text>}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
