import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { canAdmin, fmtDateTime } from '../lib/rules'
import { extensao, fmtTamanho, LIMITE_ANEXO, MAX_ANEXOS, nomeSeguro } from '../lib/anexos'
import { btnG, btnP, btnSm, Msg } from './ui'

interface Anexo { id: string; nome: string; tamanho: number; tipo: string; caminho: string; criado_por: string; criado_em: string; usuario?: { nome: string } | null }
const BUCKET = 'anexos-chamados'
const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}
/** Confere extensão, tamanho e o cabeçalho real do arquivo. Devolve a mensagem de erro ou null. */
function validar(nome: string, tamanho: number, cab: Uint8Array): string | null {
  const ext = extensao(nome)
  if (!(ext in MIME)) return `“${nome}”: use imagem (PNG, JPG), PDF, Word ou Excel.`
  if (tamanho <= 0) return `“${nome}”: o arquivo está vazio.`
  if (tamanho > LIMITE_ANEXO) return `“${nome}”: passa de 10 MB (${fmtTamanho(tamanho)}).`
  const b = (...v: number[]) => v.every((x, i) => cab[i] === x)
  const ok = ext === 'png' ? b(0x89, 0x50, 0x4e, 0x47) : ext === 'jpg' || ext === 'jpeg' ? b(0xff, 0xd8, 0xff) : ext === 'pdf' ? b(0x25, 0x50, 0x44, 0x46)
    : ext === 'docx' || ext === 'xlsx' ? b(0x50, 0x4b, 0x03, 0x04) : b(0xd0, 0xcf, 0x11, 0xe0)
  return ok ? null : `“${nome}”: o conteúdo não parece ser um ${ext.toUpperCase()} válido.`
}

/** Anexos do chamado: imagens, PDF, Word e Excel (até 10 MB cada). */
export default function AnexosChamado({ id, podeAnexar }: { id: string; podeAnexar: boolean }) {
  const { profile } = useAuth()
  const [lista, setLista] = useState<Anexo[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const r = await supabase.from('chamado_anexos').select('*, usuario:profiles(nome)').eq('chamado_id', id).order('criado_em', { ascending: true })
    if (r.error) return setErr(r.error.message)
    setLista((r.data || []) as unknown as Anexo[])
  }, [id])
  useEffect(() => { load() }, [load])

  async function enviar(files: FileList | null) {
    if (!files || !files.length) return
    setErr(''); setOk(''); setBusy(true)
    const enviados: string[] = []; const erros: string[] = []
    let total = lista.length
    for (const f of Array.from(files)) {
      if (total >= MAX_ANEXOS) { erros.push(`Limite de ${MAX_ANEXOS} anexos por chamado atingido.`); break }
      const v = validar(f.name, f.size, new Uint8Array(await f.slice(0, 8).arrayBuffer())); if (v) { erros.push(v); continue }
      if (lista.some((a) => a.nome === f.name && a.tamanho === f.size)) { erros.push(`“${f.name}” já está anexado.`); continue }
      const ext = extensao(f.name), caminho = `${id}/${crypto.randomUUID()}-${nomeSeguro(f.name)}`
      const up = await supabase.storage.from(BUCKET).upload(caminho, f, { contentType: MIME[ext], upsert: false })
      if (up.error) { erros.push(`“${f.name}”: não foi possível enviar (${up.error.message}).`); continue }
      const ins = await supabase.from('chamado_anexos').insert({ chamado_id: id, nome: f.name, tamanho: f.size, tipo: MIME[ext], caminho })
      if (ins.error) { await supabase.storage.from(BUCKET).remove([caminho]); erros.push(`“${f.name}”: não foi possível registrar (${ins.error.message}).`); continue }
      enviados.push(f.name); total++
    }
    setBusy(false); if (ref.current) ref.current.value = ''
    if (enviados.length) setOk(enviados.length === 1 ? `“${enviados[0]}” anexado.` : `${enviados.length} arquivos anexados.`)
    if (erros.length) setErr(erros.join(' '))
    load()
  }
  async function baixar(a: Anexo) {
    setErr('')
    const r = await supabase.storage.from(BUCKET).createSignedUrl(a.caminho, 60, { download: a.nome })
    if (r.error || !r.data) return setErr('Não foi possível baixar: ' + (r.error?.message || 'tente novamente.'))
    const l = document.createElement('a'); l.href = r.data.signedUrl; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove()
  }
  async function remover(a: Anexo) {
    setErr(''); setOk('')
    const d = await supabase.from('chamado_anexos').delete().eq('id', a.id).select('id')
    if (d.error) return setErr('Não foi possível remover: ' + d.error.message)
    if (!d.data?.length) return setErr('Você só pode remover o que você mesmo anexou (ou ser Analista Sr, Gerente ou Diretor).')
    await supabase.storage.from(BUCKET).remove([a.caminho])
    setOk(`“${a.nome}” removido.`); load()
  }

  return (
    <div className="sm:col-span-2">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-600">Anexos {lista.length > 0 && <span className="font-normal text-slate-500">({lista.length})</span>}</span>
        {podeAnexar && (
          <label className={btnP + ' ' + btnSm + ' cursor-pointer ' + (busy ? 'pointer-events-none opacity-60' : '')}>
            {busy ? 'Enviando…' : 'Adicionar anexos'}
            <input ref={ref} type="file" hidden multiple accept=".png,.jpg,.jpeg,.pdf,.doc,.docx,.xls,.xlsx" aria-label="Adicionar anexos ao chamado" disabled={busy} onChange={(e) => enviar(e.target.files)} />
          </label>
        )}
      </div>
      <p className="mb-2 text-xs text-slate-500">Imagem (PNG, JPG), PDF, Word ou Excel, até {LIMITE_ANEXO / 1024 / 1024} MB por arquivo.</p>
      {err && <Msg kind="erro">{err}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
      {lista.length === 0 ? <p className="text-sm text-slate-400">Nenhum anexo.</p> : (
        <ul className="divide-y divide-slate-100 rounded-md border border-linha text-sm">
          {lista.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink" title={a.nome}>{a.nome}</div>
                <div className="text-xs text-slate-500">{extensao(a.nome).toUpperCase()} · {fmtTamanho(a.tamanho)} · {a.usuario?.nome || 'Usuário'} · {fmtDateTime(a.criado_em)}</div>
              </div>
              <button type="button" className={btnG + ' ' + btnSm} onClick={() => baixar(a)}>Baixar</button>
              {(a.criado_por === profile?.id || canAdmin(profile!.perfil)) && <button type="button" className="text-xs text-red-600 underline" onClick={() => remover(a)}>remover</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
