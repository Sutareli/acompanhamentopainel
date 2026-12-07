import { ETAPA_INFO, etapaIdx } from '../lib/funilProjetos'
import { fmtDate } from '../lib/rules'

/** Linha do tempo das 8 etapas do funil do projeto, com a data em que entrou em cada etapa já cumprida. */
export default function FunilProjeto({ fase, datas, compacto = false }: { fase?: string | null; datas?: Record<string, string> | null; compacto?: boolean }) {
  const atual = etapaIdx(fase)
  const cor = ETAPA_INFO[atual].cor
  return (
    <ol className="flex w-full items-start" aria-label="Etapas do funil do projeto">
      {ETAPA_INFO.map((f, i) => {
        const feita = i < atual, ativa = i === atual
        const d = datas?.[f.k]
        return (
          <li key={f.k} className="relative flex min-w-0 flex-1 flex-col items-center text-center" title={`${i + 1}. ${f.label}${d && i <= atual ? ' · ' + fmtDate(d) : ''}`}>
            {i > 0 && <span className="absolute left-0 right-1/2 top-[11px] h-0.5" style={{ background: i <= atual ? cor : '#e2e8f0' }} aria-hidden />}
            {i < ETAPA_INFO.length - 1 && <span className="absolute left-1/2 right-0 top-[11px] h-0.5" style={{ background: i < atual ? cor : '#e2e8f0' }} aria-hidden />}
            <span className={'relative z-10 flex items-center justify-center rounded-full border-2 font-bold ' + (compacto ? 'h-[16px] w-[16px] text-[9px]' : 'h-[22px] w-[22px] text-[11px]')}
              style={feita ? { background: f.cor, borderColor: f.cor, color: '#fff' } : ativa ? { background: '#fff', borderColor: f.cor, color: f.cor, boxShadow: `0 0 0 3px ${f.cor}33` } : { background: '#fff', borderColor: '#cbd5e1', color: '#94a3b8' }}>
              {feita ? '✓' : i + 1}
            </span>
            {!compacto && (<>
              <span className={'mt-1 w-full truncate text-[10px] leading-tight ' + (ativa ? 'font-bold' : feita ? 'font-semibold text-slate-600' : 'text-slate-400')} style={ativa ? { color: f.cor } : undefined}>{f.curto}</span>
              <span className="text-[10px] leading-tight text-slate-500">{i <= atual ? (d ? fmtDate(d).slice(0, 5) : '—') : ''}</span>
            </>)}
          </li>
        )
      })}
    </ol>
  )
}
