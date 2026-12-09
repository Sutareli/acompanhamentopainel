import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { anotar } from '../lib/caixaIdeias'

/** Post-it flutuante: anota ideias rápidas em qualquer tela (Alt+N). Elas caem na Caixa de ideias do To do diário.
 *  "Fixar na tela" abre o post-it numa janelinha que fica por cima de todos os programas do computador
 *  (Document Picture-in-Picture, Chrome/Edge no computador). */
interface PipApi { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null }
const pipApi = (): PipApi | null => (typeof window !== 'undefined' && 'documentPictureInPicture' in window ? (window as unknown as { documentPictureInPicture: PipApi }).documentPictureInPicture : null)

export default function PostIt({ uid, pendentes, onAbrirCaixa }: { uid: string; pendentes: number; onAbrirCaixa: () => void }) {
  const [aberto, setAberto] = useState(() => new URLSearchParams(location.search).get('ideia') === '1')
  const [pip, setPip] = useState<Window | null>(null)

  // atalho Alt+N em qualquer tela; o atalho do app instalado abre com ?ideia=1
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); if (pip) pip.focus(); else setAberto((a) => !a) } }
    window.addEventListener('keydown', k)
    if (new URLSearchParams(location.search).get('ideia') === '1') history.replaceState(null, '', location.pathname)
    return () => window.removeEventListener('keydown', k)
  }, [pip])
  useEffect(() => () => { pip?.close() }, [pip])

  async function fixar() {
    const api = pipApi(); if (!api) return
    try {
      const w = await api.requestWindow({ width: 320, height: 300 })
      // leva os estilos da plataforma para a janelinha
      for (const ss of Array.from(document.styleSheets)) {
        try { const st = w.document.createElement('style'); st.textContent = Array.from(ss.cssRules).map((r) => r.cssText).join('\n'); w.document.head.appendChild(st) }
        catch { if (ss.href) { const l = w.document.createElement('link'); l.rel = 'stylesheet'; l.href = ss.href; w.document.head.appendChild(l) } }
      }
      w.document.title = 'Nova ideia'
      w.document.body.style.margin = '0'; w.document.body.style.background = '#FFF3A3'
      w.addEventListener('pagehide', () => setPip(null))
      setAberto(false); setPip(w)
    } catch { /* o navegador recusou abrir a janela */ }
  }
  const podeFixar = !!pipApi()

  return (
    <>
      {pip && createPortal(<Nota uid={uid} pendentes={pendentes} fixo onAbrirCaixa={() => { window.focus(); onAbrirCaixa() }} onFechar={() => pip.close()} />, pip.document.body)}
      <div className="app-menu postit-flutuante fixed bottom-20 right-4 z-50 md:bottom-6 md:right-6">
        {aberto && !pip && (
          <div className="mb-3 w-72 origin-bottom-right rotate-[-0.6deg] rounded-sm shadow-[0_10px_25px_-5px_rgba(60,40,0,0.35)] ring-1 ring-amber-300/60">
            <Nota uid={uid} pendentes={pendentes} onAbrirCaixa={() => { setAberto(false); onAbrirCaixa() }} onFechar={() => setAberto(false)} onFixar={podeFixar ? fixar : undefined} fecharAoSalvar />
          </div>
        )}
        <button onClick={() => (pip ? pip.focus() : setAberto((a) => !a))} title={pip ? 'O post-it está fixado na tela' : 'Anotar ideia (Alt+N)'} aria-label="Anotar ideia" aria-expanded={aberto}
          className="relative ml-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FFE45C] text-xl shadow-lg shadow-amber-900/20 ring-1 ring-amber-400/70 transition hover:-translate-y-0.5 hover:rotate-[-4deg] hover:shadow-xl">
          <span aria-hidden>{pip ? '📌' : '📝'}</span>
          {pendentes > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[20px] rounded-full bg-[#6A2FC9] px-1.5 text-center text-[11px] font-bold leading-5 text-white ring-2 ring-white">{pendentes}</span>}
        </button>
      </div>
    </>
  )
}

function Nota({ uid, pendentes, fixo, onAbrirCaixa, onFechar, onFixar, fecharAoSalvar }: { uid: string; pendentes: number; fixo?: boolean; onAbrirCaixa: () => void; onFechar: () => void; onFixar?: () => void; fecharAoSalvar?: boolean }) {
  const [txt, setTxt] = useState('')
  const [ok, setOk] = useState('')
  const [err, setErr] = useState('')
  const [salvando, setSalvando] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { setTimeout(() => ref.current?.focus(), 40) }, [])

  async function salvar() {
    if (!txt.trim() || salvando) return
    setSalvando(true); setErr('')
    try {
      const n = await anotar(uid, txt)
      setTxt(''); setOk(n > 1 ? `${n} ideias anotadas ✓` : 'Anotado ✓')
      setTimeout(() => { setOk(''); if (fecharAoSalvar) onFechar(); else setTimeout(() => ref.current?.focus(), 20) }, 900)
    } catch (e) { setErr((e as Error).message) }
    setSalvando(false)
  }

  return (
    <div className={'flex flex-col bg-[#FFF3A3] p-3 ' + (fixo ? 'h-screen' : 'rounded-sm')} role="dialog" aria-label="Anotar ideia">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-amber-900/80">{fixo ? '📌 Nova ideia' : 'Nova ideia'}</span>
        <span className="flex items-center gap-1">
          {onFixar && <button className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-amber-900/70 hover:bg-amber-900/10 hover:text-amber-950" onClick={onFixar} title="Abre o post-it numa janelinha que fica por cima de todos os programas">📌 Fixar na tela</button>}
          <button className="rounded px-1 text-lg leading-none text-amber-900/60 hover:text-amber-900" onClick={onFechar} aria-label={fixo ? 'Desafixar' : 'Fechar'} title={fixo ? 'Desafixar' : 'Fechar'}>×</button>
        </span>
      </div>
      {ok ? <p className={'flex items-center justify-center text-center text-sm font-semibold text-amber-900 ' + (fixo ? 'flex-1' : 'py-6')}>{ok}</p> : (
        <textarea ref={ref} value={txt} onChange={(e) => setTxt(e.target.value)} rows={4} maxLength={3000}
          placeholder="O que veio à cabeça? Uma ideia por linha."
          className={'w-full resize-none bg-transparent text-sm leading-6 text-amber-950 placeholder:text-amber-900/40 focus:outline-none ' + (fixo ? 'flex-1' : '')}
          style={{ backgroundImage: 'repeating-linear-gradient(transparent, transparent 23px, rgba(146,98,0,0.18) 23px, rgba(146,98,0,0.18) 24px)' }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); salvar() } if (e.key === 'Escape' && !fixo) onFechar() }} />
      )}
      {err && <p className="mt-1 text-xs text-red-700">{err}</p>}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-amber-900/70">
        <span>Enter salva · Shift+Enter nova linha</span>
        <button className="rounded-md bg-amber-900/85 px-2.5 py-1 font-semibold text-[#FFF3A3] hover:bg-amber-900 disabled:opacity-40" disabled={!txt.trim() || salvando} onClick={salvar}>{salvando ? '…' : 'Anotar'}</button>
      </div>
      {pendentes > 0 && <button className="mt-2 w-full border-t border-amber-900/15 pt-2 text-left text-[11px] font-semibold text-amber-900/80 hover:text-amber-950" onClick={onAbrirCaixa}>{pendentes} ideia(s) na caixa · distribuir no To do diário →</button>}
    </div>
  )
}
