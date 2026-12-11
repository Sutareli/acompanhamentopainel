import type { Semana } from '../nativo/painel'

/** Gráficos do Painel nativo (SVG): mesmas cores, rótulos e escalas dos gráficos da planilha. */
const TXT = '#6b7185', ROT = '#1d2230', LINHA = '#e3e6ee', GRADE = '#eef0f4'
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

/** Pareto: colunas (ocorrências) + linha de % acumulado (eixo à direita, 0–100%) */
export function Pareto({ itens }: { itens: { categoria: string; qtd: number; acum: number }[] }) {
  const W = 760, H = 260, l = 34, r = 40, t = 20, b = 56, aw = W - l - r, ah = H - t - b
  if (!itens.length) return <p className="py-12 text-center text-xs text-slate-400">Sem problemas relatados no recorte.</p>
  /* barras em % do total de ocorrências (o total vem do acumulado do último item, pois a lista pode estar limitada às maiores categorias) */
  const ultimo = itens[itens.length - 1], total = ultimo.acum > 0 ? itens.reduce((a, i) => a + i.qtd, 0) / ultimo.acum : itens.reduce((a, i) => a + i.qtd, 0)
  const pct = (q: number) => (total > 0 ? q / total : 0), n = itens.length, bw = (aw / n) * 0.65
  const fp = (v: number) => (v >= 0.1 || v === 0 ? Math.round(v * 100) : (v * 100).toFixed(1).replace('.', ',')) + '%'
  const cx = (i: number) => l + (i + 0.5) * (aw / n), yq = (v: number) => t + ah - v * ah, yp = (v: number) => t + ah - v * ah
  const d = itens.map((i, k) => (k ? 'L' : 'M') + cx(k).toFixed(1) + ' ' + yp(i.acum).toFixed(1)).join('')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Pareto dos problemas relatados">
      {[0, 0.25, 0.5, 0.75, 1].map((g) => <g key={g}><line x1={l} x2={W - r} y1={yp(g)} y2={yp(g)} stroke={GRADE} /><text x={l - 5} y={yp(g) + 3} textAnchor="end" fontSize="9" fill={TXT}>{Math.round(g * 100)}%</text></g>)}
      {itens.map((i, k) => (
        <g key={k}>
          <rect x={cx(k) - bw / 2} y={yq(pct(i.qtd))} width={bw} height={t + ah - yq(pct(i.qtd))} rx="2" fill="#4f46b5"><title>{`${i.categoria}: ${fp(pct(i.qtd))} do total (${i.qtd})`}</title></rect>
          <text x={cx(k)} y={yq(pct(i.qtd)) - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill={ROT}>{fp(pct(i.qtd))}</text>
          <text x={cx(k)} y={t + ah + 14} textAnchor="middle" fontSize="9" fill={TXT}>{i.categoria.length > 16 ? i.categoria.slice(0, 15) + '…' : i.categoria}<title>{i.categoria}</title></text>
        </g>
      ))}
      <path d={d} fill="none" stroke="#0e9fb5" strokeWidth="2.5" />
      {itens.map((i, k) => <circle key={k} cx={cx(k)} cy={yp(i.acum)} r="3.5" fill="#0e9fb5" stroke="#fff" strokeWidth="1.2" />)}
    </svg>
  )
}

/** Barras horizontais de duas séries (mês anterior × mês de referência) */
export function BarrasMesMes({ nomes, ant, atual, rotAnt, rotRef, max = 1.2 }: { nomes: string[]; ant: number[]; atual: number[]; rotAnt: string; rotRef: string; max?: number }) {
  const W = 460, lab = 130, area = W - lab - 40
  if (!nomes.length) return <p className="py-10 text-center text-xs text-slate-400">Sem dados no recorte.</p>
  const lh = 40, H = nomes.length * lh + 22
  const m = max === 0 ? Math.max(0.0001, ...ant, ...atual) * 1.15 : max
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      {nomes.map((n, i) => {
        const y = 6 + i * lh
        return (
          <g key={i}>
            <text x={lab - 6} y={y + 17} textAnchor="end" fontSize="10" fill={TXT}>{n.length > 22 ? n.slice(0, 21) + '…' : n}<title>{n}</title></text>
            {([[ant[i], '#c9cbe8', 0], [atual[i], '#4f46b5', 1]] as [number, string, number][]).map(([v, c, k]) => (
              <g key={k}><rect x={lab} y={y + k * 15} width={(Math.min(v, m) / m) * area} height="13" rx="2" fill={c} /><text x={lab + (Math.min(v, m) / m) * area + 4} y={y + k * 15 + 10} fontSize="9" fontWeight="700" fill={ROT}>{pc(v)}</text></g>
            ))}
          </g>
        )
      })}
      <g fontSize="9" fill={TXT}><rect x={lab} y={H - 12} width="9" height="9" fill="#c9cbe8" /><text x={lab + 13} y={H - 4}>{rotAnt}</text><rect x={lab + 70} y={H - 12} width="9" height="9" fill="#4f46b5" /><text x={lab + 83} y={H - 4}>{rotRef}</text></g>
    </svg>
  )
}

/** Colunas de duas séries por motivo (mês anterior × mês de referência) */
export function ColunasMesMes({ nomes, ant, atual, rotAnt, rotRef }: { nomes: string[]; ant: number[]; atual: number[]; rotAnt: string; rotRef: string }) {
  const W = 460, H = 200, base = 150, topo = 18, alt = base - topo, n = nomes.length
  if (!n) return <p className="py-10 text-center text-xs text-slate-400">Sem motivos na base.</p>
  const gw = W / n
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      <line x1="0" x2={W} y1={base} y2={base} stroke={LINHA} />
      {nomes.map((nm, i) => (
        <g key={i}>
          {([[ant[i], '#c9cbe8', 0], [atual[i], '#4f46b5', 1]] as [number, string, number][]).map(([v, c, k]) => {
            const bw = gw * 0.28, x = i * gw + gw * 0.5 - bw + k * bw, h = (Math.min(v, 1.2) / 1.2) * alt
            return <g key={k}><rect x={x} y={base - h} width={bw - 2} height={h} rx="2" fill={c} /><text x={x + bw / 2 - 1} y={base - h - 4} textAnchor="middle" fontSize="9" fontWeight="700" fill={ROT}>{pc(v)}</text></g>
          })}
          <text x={i * gw + gw / 2} y={base + 15} textAnchor="middle" fontSize="10" fill={TXT}>{nm.length > 18 ? nm.slice(0, 17) + '…' : nm}<title>{nm}</title></text>
        </g>
      ))}
      <g fontSize="9" fill={TXT}><rect x={W / 2 - 70} y={H - 14} width="9" height="9" fill="#c9cbe8" /><text x={W / 2 - 56} y={H - 6}>{rotAnt}</text><rect x={W / 2 + 10} y={H - 14} width="9" height="9" fill="#4f46b5" /><text x={W / 2 + 24} y={H - 6}>{rotRef}</text></g>
    </svg>
  )
}

/** Linhas dos últimos 6 meses: C-SAT (roxo) e % de negativas (vermelho) */
/** Evolução mensal do C-SAT: área suave em degradê, etiqueta por mês e o último mês em destaque com a variação. */
export function LinhasMeses({ rotulos, csat }: { rotulos: string[]; csat: (number | null)[]; neg?: (number | null)[] }) {
  // começa no primeiro mês com resposta (meses vazios no início só ocupariam espaço)
  const ini = Math.max(0, csat.findIndex((v) => v !== null))
  const rs = csat.some((v) => v !== null) ? rotulos.slice(ini) : rotulos
  const vs = csat.some((v) => v !== null) ? csat.slice(ini) : csat
  const n = rs.length
  const W = 460, H = 220, l = 34, r = 26, t = 34, b = 30, aw = W - l - r, ah = H - t - b
  const pad = 24   // folga nas pontas: etiquetas não encostam no eixo
  const xs = (i: number) => (n <= 1 ? l + aw / 2 : l + pad + (i / (n - 1)) * (aw - pad * 2))
  const ys = (v: number) => t + (1 - v) * ah
  const pts = vs.map((v, i) => (v === null ? null : { x: xs(i), y: ys(v), v, i })).filter(Boolean) as { x: number; y: number; v: number; i: number }[]
  // curva suave (monotônica) entre pontos consecutivos; mês sem dado quebra a linha
  const trechos: (typeof pts)[] = []
  pts.forEach((p, k) => { if (k && p.i === pts[k - 1].i + 1) trechos[trechos.length - 1].push(p); else trechos.push([p]) })
  const curva = (q: typeof pts) => q.map((p, k) => {
    if (!k) return `M${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    const a = q[k - 1], dx = (p.x - a.x) / 2.6
    return `C${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)} ${(p.x - dx).toFixed(1)} ${p.y.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
  }).join(' ')
  const ult = pts[pts.length - 1], ant = pts.length > 1 ? pts[pts.length - 2] : null
  const dif = ult && ant ? Math.round((ult.v - ant.v) * 100) : null
  const COR = '#4f46b5'
  return (
    <div className="relative">
      {dif !== null && (
        <span className="absolute right-0 top-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{ background: dif >= 0 ? '#ECFDF3' : '#FEF2F2', color: dif >= 0 ? '#047857' : '#B91C1C' }}
          title={`Variação de ${rs[ant!.i]} para ${rs[ult.i]}`}>
          {dif > 0 ? '▲' : dif < 0 ? '▼' : '='} {Math.abs(dif)} p.p. vs {rs[ant!.i]}
        </span>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={'C-SAT por mês: ' + pts.map((p) => `${rs[p.i]} ${pc(p.v)}`).join(', ')}>
        <defs>
          <linearGradient id="csatArea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={COR} stopOpacity="0.22" />
            <stop offset="100%" stopColor={COR} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => <g key={g}><line x1={l} x2={W - r + 10} y1={ys(g)} y2={ys(g)} stroke={GRADE} strokeDasharray={g === 0 ? undefined : '3 4'} /><text x={l - 6} y={ys(g) + 3} textAnchor="end" fontSize="9" fill={TXT}>{Math.round(g * 100)}%</text></g>)}
        {trechos.map((q, k) => q.length > 1 && <path key={'a' + k} d={`${curva(q)} L${q[q.length - 1].x.toFixed(1)} ${ys(0)} L${q[0].x.toFixed(1)} ${ys(0)} Z`} fill="url(#csatArea)" />)}
        {trechos.map((q, k) => q.length > 1 && <path key={'l' + k} d={curva(q)} fill="none" stroke={COR} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />)}
        {ult && <line x1={ult.x} x2={ult.x} y1={ult.y} y2={ys(0)} stroke={COR} strokeOpacity="0.25" strokeDasharray="2 3" />}
        {pts.map((p) => {
          const destaque = p === ult
          const txt = pc(p.v), w = txt.length * 6.4 + 12
          const ly = p.y - (destaque ? 22 : 18)
          return (
            <g key={p.i}>
              {destaque && <circle cx={p.x} cy={p.y} r="9" fill={COR} opacity="0.14" />}
              <circle cx={p.x} cy={p.y} r={destaque ? 5 : 3.75} fill={destaque ? COR : '#fff'} stroke={COR} strokeWidth="2.25" />
              <rect x={p.x - w / 2} y={ly - 10} width={w} height={16} rx={8} fill={destaque ? COR : '#fff'} stroke={destaque ? COR : LINHA} />
              <text x={p.x} y={ly + 2} textAnchor="middle" fontSize="10" fontWeight="700" fill={destaque ? '#fff' : ROT}>{txt}</text>
            </g>
          )
        })}
        {rs.map((x, i) => <text key={i} x={xs(i)} y={H - 10} textAnchor="middle" fontSize="9.5" fontWeight={ult && i === ult.i ? 700 : 400} fill={ult && i === ult.i ? ROT : TXT}>{x}</text>)}
      </svg>
    </div>
  )
}
