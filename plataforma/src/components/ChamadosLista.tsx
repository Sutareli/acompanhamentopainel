import { useEffect, useMemo, useState } from 'react'
import { Chamado, chamadoAberto, normNome, opcoesUnicas, STATUS_CHAMADO } from '../lib/chamados'
import { fmtDate } from '../lib/rules'
import { btnG, btnP, btnSm, Card, Chip, Empty, Field, inp } from './ui'

/** Chamados para o analista validar os seus: filtro por Analista Rocco, status, cliente e busca. */
const COR_STATUS: Record<string, string> = { '1': '#64748b', '2': '#2563eb', '3': '#16a34a', '4': '#d97706', '5': '#94a3b8', '6': '#94a3b8' }
const corStatus = (s: string | null) => COR_STATUS[(s || '').trim().charAt(0)] || '#64748b'

export default function ChamadosLista({ rows, meuNome, onNovo, onAbrir }: { rows: Chamado[]; meuNome: string; onNovo: () => void; onAbrir: (c: Chamado) => void }) {
  const [fRocco, setFRocco] = useState('')          // '' = todos · '__sem' = sem analista
  const [fStatus, setFStatus] = useState('abertos')  // 'abertos' · '' = todos · ou um status
  const [fCli, setFCli] = useState('')
  const [q, setQ] = useState('')
  const [soApp, setSoApp] = useState(false)
  const [limite, setLimite] = useState(100)
  const roccos = useMemo(() => opcoesUnicas(rows.map((r) => r.responsavel_rocco)), [rows])
  const clientes = useMemo(() => opcoesUnicas(rows.map((r) => r.cliente)), [rows])
  const meu = useMemo(() => roccos.find((r) => normNome(r) === normNome(meuNome)) || '', [roccos, meuNome])
  useEffect(() => { setLimite(100) }, [fRocco, fStatus, fCli, q, soApp])

  const abertosPor = useMemo(() => {
    const m = new Map<string, number>(); let sem = 0
    rows.filter(chamadoAberto).forEach((r) => { const k = roccos.find((o) => normNome(o) === normNome(r.responsavel_rocco)); if (k) m.set(k, (m.get(k) || 0) + 1); else sem++ })
    return { lista: [...m.entries()].sort((a, b) => b[1] - a[1]), sem }
  }, [rows, roccos])

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter((r) =>
      (!fRocco || (fRocco === '__sem' ? !(r.responsavel_rocco || '').trim() : normNome(r.responsavel_rocco) === normNome(fRocco))) &&
      (fStatus === '' || (fStatus === 'abertos' ? chamadoAberto(r) : r.status === fStatus)) &&
      (!fCli || normNome(r.cliente) === normNome(fCli)) && (!soApp || r.origem === 'app') &&
      (!t || [r.id_chamado, r.item_sintoma, r.descricao_sinalizacao, r.cliente, r.subcategoria, r.responsavel_rocco, r.ticket].join(' ').toLowerCase().includes(t)))
      .sort((a, b) => b.data_ref.localeCompare(a.data_ref))
  }, [rows, fRocco, fStatus, fCli, q, soApp])
  const filtrando = !!(fRocco || fStatus !== 'abertos' || fCli || q || soApp)

  return (
    <Card id="chamados-lista">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-navy">Chamados</h3>
          <p className="text-xs text-slate-500">Filtre pelo Analista Rocco para conferir os chamados de cada um. A mesma base alimenta a Análise de chamados.</p>
        </div>
        <button className={btnP} onClick={onNovo}>+ Novo chamado</button>
      </div>

      {abertosPor.lista.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
          <span className="py-1 text-slate-500">Abertos por analista:</span>
          {abertosPor.lista.map(([n, q2]) => (
            <button key={n} onClick={() => { setFRocco(fRocco === n ? '' : n); setFStatus('abertos') }}
              className={'rounded-full border px-2.5 py-1 ' + (fRocco === n ? 'border-turq bg-slate-100 font-semibold text-ink' : 'border-linha text-slate-600 hover:bg-slate-50')}>{n} <b>{q2}</b></button>
          ))}
          {abertosPor.sem > 0 && <button onClick={() => { setFRocco(fRocco === '__sem' ? '' : '__sem'); setFStatus('abertos') }} className={'rounded-full border px-2.5 py-1 ' + (fRocco === '__sem' ? 'border-turq bg-slate-100 font-semibold text-ink' : 'border-linha text-slate-600 hover:bg-slate-50')}>Sem analista <b>{abertosPor.sem}</b></button>}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Analista Rocco" className="min-w-[190px]">
          <select className={inp} value={fRocco} onChange={(e) => setFRocco(e.target.value)}>
            <option value="">Todos</option><option value="__sem">Sem analista</option>{roccos.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        {meu && <button className={(fRocco === meu ? btnP : btnG) + ' ' + btnSm + ' mb-1'} onClick={() => setFRocco(fRocco === meu ? '' : meu)}>Meus chamados</button>}
        <Field label="Status" className="min-w-[170px]">
          <select className={inp} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
            <option value="abertos">Em aberto</option><option value="">Todos</option>{STATUS_CHAMADO.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Cliente" className="min-w-[170px]"><select className={inp} value={fCli} onChange={(e) => setFCli(e.target.value)}><option value="">Todos</option>{clientes.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Buscar" className="min-w-[180px] flex-1"><input className={inp} placeholder="Nº, tema, cliente, ticket…" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={soApp} onChange={(e) => setSoApp(e.target.checked)} />Só os criados aqui</label>
        {filtrando && <button className={btnG + ' ' + btnSm + ' mb-1'} onClick={() => { setFRocco(''); setFStatus('abertos'); setFCli(''); setQ(''); setSoApp(false) }}>Limpar filtros</button>}
      </div>
      <p className="mt-2 text-xs text-slate-500">{filtrados.length} chamado(s) · mais recentes primeiro. <b>Clique em um chamado</b> para abrir os detalhes{' '}(os criados na plataforma podem ser editados e receber anexos).</p>

      {filtrados.length === 0 ? <div className="mt-3"><Empty>Nenhum chamado com esses filtros.</Empty></div> : (
        <div className="mt-3 overflow-x-auto rounded-md border border-linha">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr><th className="px-3 py-2">Nº</th><th>Data</th><th>Cliente</th><th>Subcategoria</th><th>Tema</th><th>Analista Rocco</th><th>Status</th><th className="pr-3">Prazo</th></tr>
            </thead>
            <tbody>
              {filtrados.slice(0, limite).map((c) => (
                <tr key={c.id} onClick={() => onAbrir(c)} className="cursor-pointer border-t border-linha align-top hover:bg-slate-50">
                  <td className="px-3 py-2 font-medium text-ink">{c.id_chamado || '—'}{c.origem === 'app' && <span className="ml-1 rounded bg-teal-100 px-1 py-0.5 align-middle text-[10px] font-semibold text-teal-700">aqui</span>}</td>
                  <td className="whitespace-nowrap py-2 pr-2">{fmtDate(c.data_ref)}</td>
                  <td className="max-w-[150px] py-2 pr-2">{c.cliente || '—'}</td>
                  <td className="max-w-[170px] py-2 pr-2 text-slate-600">{c.subcategoria || '—'}</td>
                  <td className="max-w-[260px] py-2 pr-2 text-slate-600"><div className="line-clamp-2">{c.item_sintoma || '—'}</div></td>
                  <td className="py-2 pr-2">{c.responsavel_rocco || <span className="text-slate-400">—</span>}</td>
                  <td className="py-2 pr-2"><Chip color={corStatus(c.status)}>{(c.status || '—').replace(/^\s*\d+\s*-\s*/, '')}</Chip></td>
                  <td className="whitespace-nowrap py-2 pr-3 text-xs">{c.prazo ? <span className={/fora/i.test(c.prazo) ? 'font-semibold text-red-600' : 'text-emerald-700'}>{c.prazo}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filtrados.length > limite && <div className="mt-3 text-center"><button className={btnG} onClick={() => setLimite(limite + 200)}>Mostrar mais ({filtrados.length - limite} restantes)</button></div>}
    </Card>
  )
}
