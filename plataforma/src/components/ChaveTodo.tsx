import { useState } from 'react'
import { gravarChave, ModoTodo, useChaveTodo } from '../lib/chaveTodo'
import { confirmar } from './Confirm'
import { btnG, btnP, Card, Msg } from './ui'

const SITUACAO: Record<ModoTodo, string> = { desligado: 'Versão anterior para todos (To do com blocos e tela Atividades).', piloto: 'Lista única só para quem está no teste. O restante do time segue na versão anterior.', todos: 'Lista única para todo o time.' }

/** Liga a lista única (To do + Atividades) ou volta para a versão anterior. Nenhum registro é apagado em nenhum dos sentidos. */
export default function ChaveTodo({ uid }: { uid: string }) {
  const { chave, instalada } = useChaveTodo()
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false)
  if (!instalada) return null

  async function mudar(modo: ModoTodo) {
    const texto: Record<ModoTodo, [string, string]> = {
      desligado: ['Voltar para a versão anterior?', 'O To do com blocos e a tela Atividades voltam para todos. Nada é apagado: o que foi criado na lista única continua em Atividades e no To do do dia em que apareceu.'],
      piloto: ['Testar a lista única?', 'Só você passa a ver a lista única. O time continua na versão anterior.'],
      todos: ['Ligar a lista única para todo o time?', 'To do e Atividades viram uma lista só, e cada analista passa a ver apenas as próprias atividades. Dá para voltar aqui a qualquer momento.'],
    }
    if (!(await confirmar({ titulo: texto[modo][0], mensagem: texto[modo][1], confirmar: modo === 'desligado' ? 'Voltar' : 'Ligar' }))) return
    setBusy(true); setErr(''); setOk('')
    const e = await gravarChave(uid, { modo, pilotos: modo === 'piloto' ? [...new Set([...chave.pilotos, uid])] : chave.pilotos })
    setBusy(false)
    if (e) setErr(e); else setOk('Pronto. Quem está com a plataforma aberta recebe a mudança ao voltar para a aba.')
  }

  return (
    <Card>
      <h3 className="mb-1 font-bold text-navy">To do e Atividades em uma lista só</h3>
      <p className="mb-3 text-sm text-slate-500">Agora: <b>{SITUACAO[chave.modo]}</b></p>
      {err && <Msg kind="erro">{err}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
      <div className="flex flex-wrap gap-2">
        {chave.modo !== 'todos' && <button className={btnP} disabled={busy} onClick={() => mudar('todos')}>Ligar para todo o time</button>}
        {chave.modo !== 'piloto' && <button className={btnG} disabled={busy} onClick={() => mudar('piloto')}>Deixar só para mim</button>}
        {chave.modo !== 'desligado' && <button className={btnG} disabled={busy} onClick={() => mudar('desligado')}>Voltar para a versão anterior</button>}
      </div>
    </Card>
  )
}
