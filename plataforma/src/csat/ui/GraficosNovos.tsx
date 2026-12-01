import type { Semana } from '../nativo/painel'

/** Gráficos do Painel nativo (SVG): mesmas cores, rótulos e escalas dos gráficos da planilha. */
const TXT = '#6B6785', ROT = '#1E1B3A', LINHA = '#E6E1F2', GRADE = '#EFEBF8'
const pc = (v: number) => Math.round(v * 100) + '%'
const COR_NOTA = ['#EF4444', '#F59E42', '#FACC5C', '#5EDCEB', '#0B7F91']

/** Distribuição das notas: colunas 1–5, % das respostas */
export function Notas({ valores }: { valores: number[] }) {
  const W = 300, H = 200, base = 168, topo = 24, alt = base - topo, max = Math.max(0.0001, ...valores) * 1.15
  const lw = W / 5
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Distribuição das notas">
      <line x1="0" x2={W} y1={base} y2={base} stroke={LINHA} />
      {valores.map((v, i) => {
        const h = (v / max) * alt, bw = lw * 0.69, x = i * lw + (lw - bw) / 2
        return (
          <g key={i}>
            <rect x={x} y={base - h} width={bw} height={h} rx="2" fill={COR_NOTA[i]} />
            <text x={x + bw / 2} y={base - h - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill={ROT}>{v > 0 ? pc(v) : ''}</text>
            <text x={x + bw / 2} y={base + 16} textAnchor="middle" fontSize="10" fill={TXT}>{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** C-SAT por motivo: barras horizontais, escala 0–115% */
export function Motivos({ nomes, valores, cor }: { nomes: string[]; valores: number[]; cor: string }) {
  const W = 300, H = 200
  if (!nomes.length) return <p className="py-10 text-center text-xs text-slate-400">Sem motivos na base.</p>
  const lab = 118, area = W - lab - 34, lh = (H - 20) / nomes.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="C-SAT por motivo avaliado">
      <line x1={lab} x2={lab} y1="6" y2={H - 14} stroke={LINHA} />
      {nomes.map((n, i) => {
        const bh = lh * 0.64, y = 10 + i * lh + (lh - bh) / 2, w = (Math.min(valores[i], 1.15) / 1.15) * area
        return (
          <g key={i}>
            <text x={lab - 6} y={y + bh / 2 + 3} textAnchor="end" fontSize="10" fill={TXT}>{n.length > 20 ? n.slice(0, 19) + '…' : n}<title>{n}</title></text>
            <rect x={lab} y={y} width={w} height={bh} rx="2" fill={cor} />
            <text x={lab + w + 4} y={y + bh / 2 + 3.5} fontSize="10" fontWeight="700" fill={ROT}>{pc(valores[i])}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** Evolução semanal do C-SAT: linha com marcadores, eixo 0–100% */
export function Evolucao({ semanas, valores, cor }: { semanas: Semana[]; valores: (number | null)[]; cor: string }) {
  const W = 300, H = 200, l = 34, r = 14, t = 16, b = 26, aw = W - l - r, ah = H - t - b
  const n = semanas.length
  if (!n) return <p className="py-10 text-center text-xs text-slate-400">Sem semanas com dados.</p>
  const xs = (i: number) => l + (n === 1 ? aw / 2 : (i / (n - 1)) * aw), ys = (v: number) => t + (1 - v) * ah
  const pts = valores.map((v, i) => (v === null ? null : [xs(i), ys(v)] as [number, number]))
  const cada = Math.max(1, Math.ceil(n / 6))
  const trechos: string[] = []; let atual = ''
  pts.forEach((p) => { if (p) atual += (atual ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); else if (atual) { trechos.push(atual); atual = '' } })
  if (atual) trechos.push(atual)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Evolução semanal do C-SAT">
      {[0, 0.25, 0.5, 0.75, 1].map((g) => (
        <g key={g}><line x1={l} x2={W - r} y1={ys(g)} y2={ys(g)} stroke={GRADE} /><text x={l - 5} y={ys(g) + 3} textAnchor="end" fontSize="9" fill={TXT}>{Math.round(g * 100)}%</text></g>
      ))}
      <line x1={l} x2={W - r} y1={ys(0)} y2={ys(0)} stroke={LINHA} />
      {trechos.map((d, i) => <path key={i} d={d} fill="none" stroke={cor} strokeWidth="2.5" />)}
      {pts.map((p, i) => p && (
        <g key={i}>
          <circle cx={p[0]} cy={p[1]} r="4" fill={cor} stroke="#fff" strokeWidth="1.5" />
          <text x={p[0]} y={p[1] - 8} textAnchor="middle" fontSize="9" fontWeight="700" fill={cor}>{pc(valores[i]!)}</text>
        </g>
      ))}
      {semanas.map((w, i) => (i % cada === 0 ? <text key={i} x={xs(i)} y={H - 8} textAnchor="middle" fontSize="9" fill={TXT}>{w.rotulo}</text> : null))}
    </svg>
  )
}
