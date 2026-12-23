import { confirmar } from '../components/Confirm'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { canAdmin, canSeeAdmin, download, fmtDate, fmtDateTime } from '../lib/rules'
import { btnG, btnP, btnSm, Card, Msg } from '../components/ui'
import { ChamadoImport, lerBase } from '../lib/chamados'
import { LeituraMicro, lerMicro, modeloMicroCsv, PessoaRef } from '../lib/microImport'
import { LeituraMelhorias, lerMelhorias } from '../lib/melhoriasImport'
import { CsatCard } from '../components/CsatImport'

/** Janela exclusiva do Analista Sr: importação das bases (chamados do backlog/Pareto e projetos). A trava real está no banco (RLS e função chamados_substituir). */
async function lerArquivo(f: File): Promise<string> {
  const buf = await f.arrayBuffer()
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('windows-1252').decode(buf) }   // CSV "ANSI" do Excel
}

const MAX_ARQ = 15 * 1024 * 1024   // limite de tamanho dos CSVs importados

export default function ImportarBases({ onNavigate }: { onNavigate: (p: string) => void }) {
  const { profile } = useAuth()
  if (!canSeeAdmin(profile?.perfil)) return <Msg kind="aviso">Esta janela é exclusiva do Analista Sr, do Gerente e do Diretor.</Msg>
  const ro = !canAdmin(profile?.perfil)   // Gerente: vê a tela, mas não importa nada (o banco também recusa)
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-ink">Importar bases</h1>
        <p className="text-sm text-slate-500">{ro ? 'Somente consulta.' : 'Exclusivo do Analista Sr, do Gerente e do Diretor.'} Envie arquivos CSV (no Excel: Salvar como → CSV UTF-8, separador ; ou ,). As bases do C-SAT Rocco aceitam também o .xlsx direto.</p>
      </div>
      <fieldset disabled={ro} className="min-w-0 space-y-4 border-0 p-0">
        <ChamadosCard onNavigate={onNavigate} />
        <MicroCard onNavigate={onNavigate} />
        <MelhoriasCard onNavigate={onNavigate} />
        <CsatCard onNavigate={onNavigate} />
      </fieldset>
    </div>
  )
}

function ChamadosCard({ onNavigate }: { onNavigate: (p: string) => void }) {
  const [atual, setAtual] = useState<{ em: string; qtd: number } | null>(null)
  const [rows, setRows] = useState<ChamadoImport[] | null>(null)
  const [nome, setNome] = useState(''); const [avisos, setAvisos] = useState<string[]>([])
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false); const [key, setKey] = useState(0)
  const [prevalece, setPrevalece] = useState(false)

  const carga = async () => { const c = await supabase.from('backlog_chamados_carga').select('em,qtd').order('em', { ascending: false }).limit(1); setAtual(c.data?.[0] || null) }
  useEffect(() => { carga() }, [])

  async function escolher(f: File | undefined) {
    setRows(null); setErr(''); setOk(''); setAvisos([]); if (!f) return
    if (f.size > MAX_ARQ) return setErr('Arquivo muito grande (máximo de 15 MB). Confira se é o CSV correto.')
    setNome(f.name)
    const r = lerBase(await lerArquivo(f))
    setAvisos(r.avisos); if (r.erro) setErr(r.erro); else setRows(r.rows)
  }
  async function desfazer() {
    if (!(await confirmar({ titulo: 'Desfazer a última carga?', mensagem: 'A base volta ao que era antes da última importação (e a atual fica guardada: dá para desfazer de novo). Atividades de Correção/manutenção já criadas pela carga errada continuam existindo e precisam ser excluídas à mão.', confirmar: 'Desfazer carga', perigo: true }))) return
    setBusy(true); setErr(''); setOk('')
    const r = await supabase.rpc('chamados_desfazer_carga'); setBusy(false)
    if (r.error) return setErr(r.error.message.includes('chamados_desfazer_carga') ? 'Função indisponível: a migração 025 ainda não foi aplicada.' : r.error.message)
    setOk(`Carga desfeita: a base voltou a ter ${r.data} chamados.`); await carga()
  }
  async function enviar() {
    if (!rows) return
    setBusy(true); setErr('')
    const r = await supabase.rpc('chamados_substituir', { p_rows: rows, p_arquivo_prevalece: prevalece })
    setBusy(false)
    if (!r.error) setPrevalece(false)
    if (r.error) return setErr('Falha na importação (a base atual foi mantida): ' + r.error.message)
    // confere se os campos de responsável foram gravados (se a migração 007 não foi executada, o banco os descarta em silêncio)
    const esperados = rows.filter((x) => x.empresa_responsavel || x.responsavel).length
    let aviso = ''
    if (esperados > 0) {
      const v = await supabase.from('backlog_chamados').select('id', { count: 'exact', head: true }).not('empresa_responsavel', 'is', null)
      if (v.error) aviso = 'A base foi importada, mas o banco ainda não tem as colunas de responsável: execute a migração supabase/007_responsaveis_chamados.sql no SQL Editor e importe de novo.'
      else if (!v.count) aviso = 'A base foi importada, mas as colunas de responsável não foram gravadas: a função de importação do banco está desatualizada. Execute a migração supabase/007_responsaveis_chamados.sql no SQL Editor e importe de novo.'
    }
    if (aviso) { setErr(aviso); setRows(null); setKey((k) => k + 1); await carga(); return }
    setOk(`Base substituída: ${rows.length} chamados importados${esperados ? ` (${esperados} com responsável)` : ''}.`); setRows(null); setKey((k) => k + 1); await carga()
  }
  const datas = rows ? rows.map((x) => x.data_ref).sort() : []
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-navy">1 · Base de chamados (Correção/manutenção)</h2>
          <p className="text-sm text-slate-600">Alimenta o <b>Análise de chamados</b> e o resumo de chamados dentro de <b>Correção/manutenção</b> (as duas telas leem esta mesma base). Use a aba <b>base</b> da planilha de análise.</p>
        </div>
        <button className={btnG + ' ' + btnSm} onClick={() => onNavigate('pareto')}>Abrir Análise de chamados →</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{atual ? `Base atual: ${atual.qtd} chamados, carregada em ${fmtDateTime(atual.em)}.` : 'Nenhuma carga registrada ainda.'} A importação <b>substitui a base de chamados</b> e <b>alimenta Correção/manutenção</b>: chamados válidos viram atividades (sem apagar nem duplicar o que já existe).</p>
      <div className="mt-3 space-y-3 text-sm">
        <input key={key} type="file" accept=".csv,text/csv" aria-label="CSV da base de chamados" onChange={(e) => escolher(e.target.files?.[0])} />
        {err && <Msg kind="erro">{err}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
        {avisos.map((a) => <Msg key={a} kind="aviso">{a}</Msg>)}
        {rows && <div className="rounded-xl bg-violet-50 p-3"><b>{nome}</b>: {rows.length} chamados · período {fmtDate(datas[0])} a {fmtDate(datas[datas.length - 1])} · {new Set(rows.map((x) => x.tipo?.toLowerCase()).filter(Boolean)).size} tipos · {new Set(rows.map((x) => x.subcategoria?.toLowerCase()).filter(Boolean)).size} subcategorias · <b>{rows.filter((x) => x.empresa_responsavel).length}</b> com empresa responsável · <b>{rows.filter((x) => x.responsavel_rocco).length}</b> com responsável ROCCO.</div>}
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-600" title="Uso pontual: os chamados cadastrados na plataforma (P00xx) que também estão no arquivo passam a ter os dados do arquivo (status etc.). Volta ao normal após a importação."><input type="checkbox" checked={prevalece} onChange={(e) => setPrevalece(e.target.checked)} /> O arquivo prevalece sobre os chamados da plataforma (só desta vez)</label>
          <button className={btnP} disabled={!rows || busy} onClick={enviar}>{busy ? 'Importando…' : rows ? `Substituir base (${rows.length})` : 'Substituir base'}</button>
          <button className={btnG} disabled={busy} onClick={desfazer} title="Devolve a base que existia antes da última importação">↩ Desfazer última carga</button>
        </div>
      </div>
    </Card>
  )
}

function MicroCard({ onNavigate }: { onNavigate: (p: string) => void }) {
  const [pessoas, setPessoas] = useState<PessoaRef[]>([])
  const [existentes, setExistentes] = useState<Set<string>>(new Set())
  const [lei, setLei] = useState<LeituraMicro | null>(null)
  const [nome, setNome] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false); const [key, setKey] = useState(0)

  async function carregaRef() {
    const [p, m] = await Promise.all([supabase.from('profiles').select('id,nome,email,ativo'), supabase.from('microdeliveries').select('demanda,responsavel_id,data_target')])
    setPessoas((p.data || []) as PessoaRef[])
    setExistentes(new Set(((m.data || []) as { demanda: string; responsavel_id: string; data_target: string }[]).map((x) => `${x.demanda.trim().toLowerCase()}|${x.responsavel_id}|${x.data_target}`)))
  }
  useEffect(() => { carregaRef() }, [])

  async function escolher(f: File | undefined) {
    setLei(null); setErr(''); setOk(''); if (!f) return
    if (f.size > MAX_ARQ) return setErr('Arquivo muito grande (máximo de 15 MB). Confira se é o CSV correto.')
    setNome(f.name); await carregaRef()
    setLei(lerMicro(await lerArquivo(f), pessoas, existentes))
  }
  async function enviar() {
    if (!lei?.rows.length) return
    setBusy(true); setErr('')
    const r = await supabase.from('microdeliveries').insert(lei.rows).select('id')   // uma única requisição: ou entra tudo ou nada
    setBusy(false)
    if (r.error) return setErr('Falha na importação (nada foi gravado): ' + r.error.message)
    setOk(`${lei.rows.length} projeto(s) importado(s).`); setLei(null); setKey((k) => k + 1); await carregaRef()
  }
  const podeImportar = !!lei && !lei.erroGeral && lei.rows.length > 0   // linhas com erro ficam de fora; as válidas entram
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-navy">2 · Projetos e atividades</h2>
          <p className="text-sm text-slate-600">Adiciona projetos em lote (não apaga as existentes; linhas iguais — mesma demanda, responsável e data target — são puladas). O histórico de criação é gravado como no cadastro manual.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnG + ' ' + btnSm} onClick={() => download('modelo-projetos.csv', modeloMicroCsv())}>Baixar modelo CSV</button>
          <button className={btnG + ' ' + btnSm} onClick={() => onNavigate('projetos')}>Abrir Projetos do time →</button>
          <button className={btnG + ' ' + btnSm} onClick={() => onNavigate('micro')}>Abrir Atividades →</button>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Colunas: DEMANDA, RESPONSÁVEL (e-mail ou nome exato de um usuário ativo), CRITICIDADE (alta/média/baixa/recorrente), DATA TARGET (dd/mm/aaaa; “Recorrente” usa o último dia do mês da coluna MÊS_REF), QUANTIDADE, A INICIAR, EM ANDAMENTO, CONCLUÍDO, CANCELADO, RESUMO, OBSERVAÇÕES, TIPO (macro ou micro; vazio = micro) e COM QUEM ESTÁ (só vale para macro; nas atividades é ignorada). Sem distribuição informada, tudo entra como “a iniciar”. Planilha de Projetos (sem as colunas CRITICIDADE e QUANTIDADE): entra como Projeto, criticidade média, 1 unidade no status da coluna STATUS; RESPONSÁVEL pode ser nome completo, primeiro nome ou iniciais (se for único). A soma dos status deve igualar a quantidade.</p>
      <div className="mt-3 space-y-3 text-sm">
        <input key={key} type="file" accept=".csv,text/csv" aria-label="CSV de projetos" onChange={(e) => escolher(e.target.files?.[0])} />
        {err && <Msg kind="erro">{err}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
        {lei?.erroGeral && <Msg kind="erro">{lei.erroGeral}</Msg>}
        {lei && !lei.erroGeral && (
          <div className="rounded-xl bg-violet-50 p-3">
            <b>{nome}</b>: {lei.rows.length} para importar · {lei.duplicadas} já existente(s)/repetida(s) puladas{lei.agrupadas ? ` · ${lei.agrupadas} ocorrência(s) repetida(s)/recorrente(s) somada(s) na mesma linha` : ''}{lei.vazias ? ` · ${lei.vazias} linha(s) em branco ignorada(s)` : ''} · {lei.erros.length} com erro (não serão importadas){lei.nomes.length ? ` · responsáveis: ${lei.nomes.join(', ')}` : ''}.
          </div>
        )}
        {lei && lei.erros.length > 0 && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
            <b>{lei.erros.length} linha(s) com problema NÃO serão importadas</b> (as demais entram normalmente; depois de corrigir essas, reenvie o arquivo — o que já entrou é pulado):
            <ul className="mt-1 list-disc pl-5">{lei.erros.slice(0, 15).map((e) => <li key={e.linha}>Linha {e.linha}: {e.msg}</li>)}</ul>
            {lei.erros.length > 15 && <p>…e mais {lei.erros.length - 15} erro(s).</p>}
          </div>
        )}
        <button className={btnP} disabled={!podeImportar || busy} onClick={enviar}>{busy ? 'Importando…' : podeImportar ? `Importar ${lei!.rows.length} projeto(s)` : 'Importar'}</button>
      </div>
    </Card>
  )
}

function MelhoriasCard({ onNavigate }: { onNavigate: (p: string) => void }) {
  const [lei, setLei] = useState<LeituraMelhorias | null>(null)
  const [nome, setNome] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false); const [key, setKey] = useState(0)
  async function escolher(f: File | undefined) {
    setLei(null); setErr(''); setOk(''); if (!f) return
    if (f.size > MAX_ARQ) return setErr('Arquivo muito grande (máximo de 15 MB). Confira se é o CSV correto.')
    setNome(f.name); setLei(lerMelhorias(await lerArquivo(f)))
  }
  async function enviar() {
    if (!lei?.itens.length) return
    setBusy(true); setErr('')
    const r = await supabase.rpc('melhorias_importar', { p_itens: lei.itens })   // uma única transação: ou entra tudo ou nada
    setBusy(false)
    if (r.error) return setErr('Falha na importação (nada foi gravado): ' + r.error.message + ' (a migração 021 foi executada?)')
    const d = r.data as { novas: number; atualizadas: number; sem_responsavel?: number }
    setOk(`${d.novas} melhoria(s) nova(s) e ${d.atualizadas} atualizada(s).` + (d.sem_responsavel ? ` ${d.sem_responsavel} nome(s) de responsável não correspondem a usuários da plataforma: defina na tela Melhorias.` : '')); setLei(null); setKey((k) => k + 1)
  }
  const pode = !!lei && !lei.erroGeral && lei.itens.length > 0
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-navy">3 · Base de melhorias</h2>
          <p className="text-sm text-slate-600">Alimenta o módulo <b>Melhorias</b>. Pode reenviar a base atualizada: melhorias novas entram e as existentes (mesmo ID) têm textos, prioridade e posição atualizados; <b>etapa, datas, prazo, % e responsável que você definiu no sistema não são desfeitos</b> (a base só faz a melhoria avançar de status, nunca voltar). Melhorias com status “Cancelado” não são importadas.</p>
        </div>
        <button className={btnG + ' ' + btnSm} onClick={() => onNavigate('melhorias')}>Abrir Melhorias →</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Colunas: ID, MÓDULO, MELHORIA, DESCRIÇÃO (resumo), DESCRIÇÃO DETALHADA, OBJETIVO, OBJETIVO DETALHADO, AS IS, TO BE, PRIORIDADE, STATUS (A Iniciar, Em andamento, Concluído), 10 PRIMEIRAS. Colunas opcionais: RESPONSÁVEL (nome de um usuário da plataforma, igual ao cadastrado; sem ele, defina na tela Melhorias), DATA DE ABERTURA (dd/mm/aaaa — habilita o filtro por data), Nº DO CHAMADO e DATA DA IDEIA. A etapa inicial vem do status (Concluído → Produção, Em andamento → Desenvolvimento), de ter chamado aberto ou de estar na lista “10 primeiras” (Priorização); as demais entram como Ideia. A planilha não traz prazo: defina nos cartões do módulo.</p>
      <div className="mt-3 space-y-3 text-sm">
        <input key={key} type="file" accept=".csv,text/csv" aria-label="CSV de melhorias" onChange={(e) => escolher(e.target.files?.[0])} />
        {err && <Msg kind="erro">{err}</Msg>}{ok && <Msg kind="ok">{ok}</Msg>}
        {lei?.erroGeral && <Msg kind="erro">{lei.erroGeral}</Msg>}
        {lei && !lei.erroGeral && (
          <div className="rounded-xl bg-violet-50 p-3">
            <b>{nome}</b>: {lei.itens.length} para importar ({lei.itens.filter((i) => i.status === 'A Iniciar').length} a iniciar · {lei.itens.filter((i) => i.status === 'Em andamento').length} em andamento · {lei.itens.filter((i) => i.status === 'Concluído').length} concluídas) · {lei.canceladas} cancelada(s) ignorada(s){lei.vazias ? ` · ${lei.vazias} linha(s) em branco` : ''} · {lei.erros.length} com erro.
          </div>
        )}
        {lei && lei.erros.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <b>{lei.erros.length} linha(s) com problema NÃO serão importadas:</b>
            <ul className="mt-1 list-disc pl-5">{lei.erros.slice(0, 15).map((e) => <li key={e.linha}>Linha {e.linha}: {e.msg}</li>)}</ul>
            {lei.erros.length > 15 && <p>…e mais {lei.erros.length - 15}.</p>}
          </div>
        )}
        <button className={btnP} disabled={!pode || busy} onClick={enviar}>{busy ? 'Importando…' : 'Importar melhorias'}</button>
      </div>
    </Card>
  )
}
