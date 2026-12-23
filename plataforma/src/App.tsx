import { useEffect, useState } from 'react'
import { useFeriados } from './lib/feriados'
import { ConfirmHost } from './components/Confirm'
import { LogoHorizontal, LogoIcone } from './components/Logo'
import { useAuth } from './auth/AuthContext'
import { ConfirmarLink, Login, SetPassword } from './auth/Login'
import { configured } from './lib/supabase'
import { btnG, Card, Msg } from './components/ui'
import Painel from './pages/Painel'
import TodoUnificado from './pages/TodoUnificado'
import Melhorias from './pages/Melhorias'
import Atas from './pages/Atas'
import Microentregas from './pages/Microentregas'
import Projetos from './pages/Projetos'
import CadastroMetas from './pages/CadastroMetas'
import AtividadesFixas from './pages/AtividadesFixas'
import Historico from './pages/Historico'
import Configuracoes from './pages/Configuracoes'
import Equipe from './pages/Equipe'
import Backlog from './pages/Backlog'
import ParetoBacklog from './pages/ParetoBacklog'
import ImportarBases from './pages/ImportarBases'
import Lixeira from './pages/Lixeira'
import Seguranca from './pages/Seguranca'
import Atencao from './pages/Atencao'
/** Atenção: retirado do menu (pouco útil). Código mantido; para voltar, troque para true. */
const MOSTRAR_ATENCAO = false
import Semanal from './pages/Semanal'
import ValidacaoMetas from './pages/ValidacaoMetas'
/** Validação de metas: oculta do menu até o diretor decidir se sai de vez. Código e dados continuam intactos; para voltar, troque para true. */
const MOSTRAR_VALIDACAO_METAS = false
import Acessos from './pages/Acessos'
import CsatRocco from './pages/CsatRocco'
import Cockpit from './pages/Cockpit'
import Jornada1a1 from './pages/Jornada1a1'
import Saude from './pages/Saude'
import { useRegistrarAcesso } from './lib/registrarAcesso'
import { AvisoCapacidade } from './components/AvisoCapacidade'
import PostIt from './components/PostIt'
import Novidades, { abrirNovidades } from './components/Novidades'
import { EscolherVerComo, FaixaVerComo } from './components/VerComo'
import { useCarregarChave } from './lib/chaveTodo'
import { useContagemIdeias } from './lib/caixaIdeias'
import { canAdmin, canSeeAdmin, canViewAll, PERFIL_LABEL } from './lib/rules'

const ITEMS: [string, string, string][] = [
  ['painel', '', 'To do diário'], ['micro', '', 'Atividades'], ['historico', '', 'Histórico'],
  ['atas', '', 'Atas importantes'], ['config', '', 'Configurações'],
]
/** Ordem do menu: itens pessoais → equipe → backlog → Importar bases (só Analista Sr). O botão Segurança fica sozinho no rodapé. */
const IMPORT_ITEM: [string, string, string][] = [['importar', '', 'Importar bases']]   // só Analista Sr
const BACKLOG_ITEMS: [string, string, string][] = [['projetos', '', 'Projetos'], ['melhorias', '', 'Melhorias'], ['backlog', '', 'Chamados']]
/** Telas que viraram abas de outra (dez/2026): o item do menu é o da tela principal, e as abas trocam entre elas. */
const ABAS: Record<string, [string, string][]> = {
  projetos: [['projetos', 'Time'], ['projetos_rocco', 'Rocco']],
  backlog: [['backlog', 'Lista'], ['pareto', 'Análise']],
  historico: [['historico', 'Histórico'], ['lixeira', 'Lixeira']],
}
const PRINCIPAL_DA_ABA: Record<string, string> = { projetos_rocco: 'projetos', pareto: 'backlog', lixeira: 'historico' }

/** Agrupa o menu: uma folga entre grupos (rotina pessoal · equipe · chamados e melhorias · administração). */
const grupoMenu = (k: string) => (['atencao'].includes(k) ? 0 : ['equipe', 'cockpit', 'fixas', 'umaum', 'minhajornada', 'acessos', 'semanal', 'metas', 'cadmetas', 'csat', 'saude'].includes(k) ? 2 : ['projetos', 'melhorias', 'backlog'].includes(k) ? 3 : k === 'importar' ? 4 : 1)

export default function App() {
  const { session, profile, realProfile, verComo, loading, authError, needsPassword, pendingLink, signOut } = useAuth()
  const [escolhendo, setEscolhendo] = useState(false)   // janela "Ver como"
  const [pg, setPage] = useState<string | null>(null)   // null = tela inicial do perfil (viewers: Atenção · demais: To do diário)
  const [abreDemais, setAbreDemais] = useState(false)
  const [manual, setManual] = useState<Record<string, boolean>>({})   // submenus abertos/fechados à mão (senão abre o que contém a página atual)   // Diretor: pasta "Demais itens" do menu
  useRegistrarAcesso(!!profile)   // marca o dia como "acessou" (visão Acesso da equipe)
  useFeriados(!!profile)   // carrega os feriados do SLA e re-renderiza quando chegam
  const ideias = useContagemIdeias(!!profile)   // Caixa de ideias (post-it): contador no menu To do diário
  const chave = useCarregarChave(profile?.id)   // To do unificado (migração 066): liga a lista única ou volta para To do + Atividades
  // Tela cheia (Status Rocco, Validação de metas…): o menu lateral some; o botão "☰ Menu" abre o menu por cima sem sair da tela cheia,
  // para navegar a outro módulo e voltar (o Status Rocco reabre na mesma reunião e no mesmo tópico).
  const [telaCheia, setTelaCheia] = useState(false); const [menuFlutuante, setMenuFlutuante] = useState(false)
  useEffect(() => {
    const h = () => { const on = !!document.fullscreenElement; document.documentElement.classList.toggle('tela-cheia', on); setTelaCheia(on); if (!on) setMenuFlutuante(false) }
    document.addEventListener('fullscreenchange', h); h()
    return () => document.removeEventListener('fullscreenchange', h)
  }, [])
  useEffect(() => { document.documentElement.classList.toggle('menu-flutuante', menuFlutuante) }, [menuFlutuante])
  // Menu oculto (qualquer módulo): o conteúdo ocupa a tela toda; o botão "☰ Menu" abre o menu por cima. Preferência fica salva no navegador.
  const [menuOculto, setMenuOculto] = useState(() => { try { return localStorage.getItem('menu-oculto') === '1' } catch { return false } })
  useEffect(() => { document.documentElement.classList.toggle('menu-oculto', menuOculto); try { localStorage.setItem('menu-oculto', menuOculto ? '1' : '0') } catch { /* sem armazenamento */ } }, [menuOculto])

  if (!configured) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="max-w-md">
          <Msg kind="aviso">Configuração pendente</Msg>
          <p className="text-sm">Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> (arquivo <code>.env.local</code> ou variáveis de ambiente do Cloudflare Pages) e publique novamente.</p>
        </Card>
      </div>
    )
  }
  if (loading || (profile && !chave.pronto)) return <div className="flex min-h-screen items-center justify-center text-slate-500">Carregando…</div>
  if (pendingLink) return <ConfirmarLink />
  if (!session) return <Login />
  if (needsPassword) return <SetPassword />
  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="max-w-md text-center">
          {authError ? <Msg kind="erro">{authError}</Msg> : <p className="text-slate-500">Carregando perfil…</p>}
          <button className={btnG} onClick={signOut}>Sair</button>
        </Card>
      </div>
    )
  }

  // Perfis com visão de equipe (somente consulta das jornadas + consolidado). A trava real está nas políticas RLS do banco.
  const podeVerComo = !!realProfile && canAdmin(realProfile.perfil)
  const abrirVerComo = () => setEscolhendo(true)
  const viewer = canViewAll(profile.perfil)
  const lider = profile.perfil === 'analista' && !!profile.lidera_guardioes   // líder dos guardiões: cuida das atividades fixas deles
  const gestor1a1 = profile.perfil === 'analista_sr' || profile.perfil === 'gerente'   // 1:1: só quem é is_manager() no banco
  const diretor = profile.perfil === 'diretor'   // visão gerencial: só 4 itens à vista; o resto fica em "Demais itens"
  const soMetas = !!profile.so_metas   // conta só do Cadastro de metas: entra direto nele e não vê o resto
  const veMetas = viewer || soMetas || !!profile.edita_metas || profile.perfil === 'analista'
  const ITEM_METAS: [string, string, string] = ['cadmetas', '', 'Cadastro de metas']
  const page = soMetas ? 'cadmetas' : pg ?? (diretor ? 'projetos' : viewer && MOSTRAR_ATENCAO ? 'atencao' : 'painel')
  const unificado = chave.ativo && !soMetas
  const itemDoMenu = (k: string) => (unificado && k === 'micro' ? 'painel' : PRINCIPAL_DA_ABA[k] || k)   // na lista única, "Atividades" é a Visão geral do To do
  const doMenu = unificado ? ITEMS.filter(([k]) => k !== 'micro').map((i): [string, string, string] => (i[0] === 'painel' ? ['painel', '', 'To do'] : i)) : ITEMS
  const todos: [string, string, string][] = soMetas ? [ITEM_METAS] : viewer
    ? [...(MOSTRAR_ATENCAO ? [['atencao', '', 'Atenção'] as [string, string, string]] : []), ...doMenu, ['equipe', '', canSeeAdmin(profile.perfil) ? 'Gestão da equipe' : 'Visão consolidada'], ['cockpit', '', 'Cockpit'], ...(gestor1a1 ? [['umaum', '', 'Jornada 1:1'] as [string, string, string]] : []), ...(canSeeAdmin(profile.perfil) ? [['acessos', '', 'Acesso da equipe'] as [string, string, string]] : []), ...(canSeeAdmin(profile.perfil) ? [['semanal', '', 'Status Rocco'] as [string, string, string]] : []), ...(canViewAll(profile.perfil) ? [...(MOSTRAR_VALIDACAO_METAS ? [['metas', '', 'Validação de metas'] as [string, string, string]] : []), ITEM_METAS] : []), ['csat', '', 'C-SAT Rocco'], ['saude', '', 'Índice de Saúde'], ...BACKLOG_ITEMS, ...(canSeeAdmin(profile.perfil) ? IMPORT_ITEM : [])]
    : [...doMenu.filter(([k]) => k !== 'config'), ...(profile.perfil === 'analista' ? [['cockpit', '', profile.lidera_guardioes ? 'Cockpit e guardiões' : 'Meu cockpit'] as [string, string, string], ...(lider ? [['fixas', '', 'Atividades dos guardiões'] as [string, string, string]] : []), ['minhajornada', '', 'Minha jornada 1:1'] as [string, string, string], ['csat', '', 'C-SAT Rocco'] as [string, string, string], ['saude', '', 'Índice de Saúde'] as [string, string, string]] : []), ...(profile.edita_metas || profile.perfil === 'analista' ? [ITEM_METAS] : []), ...BACKLOG_ITEMS]   // Analistas e Guardiões não veem Configurações
  const PRINCIPAIS_DIRETOR = ['projetos', unificado ? 'painel' : 'micro', 'melhorias', 'backlog', 'csat', 'saude']
  const principais = diretor ? PRINCIPAIS_DIRETOR.map((k) => todos.find(([x]) => x === k)!).filter(Boolean) : todos
  const demais: [string, string, string][] = diretor ? [...todos.filter(([k]) => !PRINCIPAIS_DIRETOR.includes(k)), ['seguranca', '', 'Segurança']] : []
  const demaisAberto = diretor && (abreDemais || demais.some(([k]) => k === itemDoMenu(pg || '')))
  const items: [string, string, string][] = diretor ? [...principais, ...demais] : todos   // (celular: lista única)
  /** Botão de item do menu lateral (recuado quando está dentro de um submenu). */
  const botaoMenu = ([k, , l]: [string, string, string], recuo: boolean) => (
    <button key={k} onClick={() => { setPage(k); setMenuFlutuante(false) }} aria-current={itemDoMenu(view) === k ? 'page' : undefined}
      className={'menu-item relative mt-px flex w-full items-center rounded-lg py-[7px] pr-3 text-left text-[13.5px] ' + (recuo ? 'pl-5 ' : 'pl-3 ') + (itemDoMenu(view) === k ? 'menu-ativo bg-white/[0.08] font-medium text-white' : 'border-transparent text-[#a9aec4] hover:bg-white/[0.05] hover:text-white')}>
      {l}{k === 'painel' && ideias > 0 && <span className="ml-auto rounded-full bg-amber-300/90 px-1.5 text-[11px] font-semibold text-amber-950" title="Ideias esperando na Caixa de ideias">📝 {ideias}</span>}
    </button>
  )
  const submenus = ([
    { k: 'rotina', t: 'Minha rotina', keys: ['painel', 'micro', 'historico', 'atas', 'config'] },
    { k: 'equipe', t: 'Equipe', keys: ['equipe', 'cockpit', 'fixas', 'umaum', 'minhajornada', 'acessos', 'semanal', 'metas', 'cadmetas', 'csat', 'saude'] },
    { k: 'chamados', t: 'Chamados e melhorias', keys: ['projetos', 'melhorias', 'backlog'] },
  ]).map((g) => ({ ...g, itens: g.keys.map((k) => todos.find(([x]) => x === k)!).filter(Boolean) })).filter((g) => g.itens.length && !soMetas)
  const pag = page === 'jornadas' ? 'equipe' : page   // 'Jornadas da equipe' agora é um gatilho de análise dentro de Equipe
  const view = soMetas ? 'cadmetas' : (pag === 'atencao' && !MOSTRAR_ATENCAO) || (pag === 'metas' && !MOSTRAR_VALIDACAO_METAS) || (pag === 'cadmetas' && !veMetas) || (pag === 'fixas' && !lider) || ((pag === 'equipe' || (pag === 'cockpit' && profile.perfil !== 'analista') || pag === 'metas' || pag === 'umaum' || (pag === 'csat' && profile.perfil !== 'analista') || (pag === 'saude' && profile.perfil !== 'analista') || pag === 'config') && !viewer) || (pag === 'umaum' && !gestor1a1) || (pag === 'minhajornada' && profile.perfil !== 'analista') || ((pag === 'importar' || pag === 'seguranca' || pag === 'semanal' || pag === 'acessos') && !canAdmin(profile.perfil)) ? 'painel' : pag

  return (
    <div className="min-h-screen">
      <ConfirmHost />
      <FaixaVerComo />
      {((telaCheia && !soMetas) || menuOculto) && (<>
        {menuFlutuante && <div className="fixed inset-0 z-[49] bg-[#101325]/35 backdrop-blur-[1px]" onClick={() => setMenuFlutuante(false)} aria-hidden />}
        <button onClick={() => setMenuFlutuante((v) => !v)} aria-expanded={menuFlutuante} title={telaCheia ? 'Abrir o menu sem sair da tela cheia' : 'Abrir o menu'}
          className={'botao fixed bottom-4 z-[55] hidden items-center' + (menuFlutuante ? ' left-[236px]' : ' left-4') + ' gap-2 rounded-full bg-[#171a30]/90 px-4 py-2 text-sm font-medium text-white shadow-lg ring-1 ring-white/10 backdrop-blur hover:bg-[#171a30] md:inline-flex'}>
          <svg aria-hidden width="14" height="14" viewBox="0 0 16 16"><path d={menuFlutuante ? 'M4 4l8 8M12 4l-8 8' : 'M2.5 4h11M2.5 8h11M2.5 12h11'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          {menuFlutuante ? 'Fechar menu' : 'Menu'}
        </button>
      </>)}
      {escolhendo && <EscolherVerComo onClose={() => setEscolhendo(false)} onEscolhido={() => { setEscolhendo(false); setPage(null); setManual({}); setAbreDemais(false) }} />}
      <aside className="app-menu menu-lateral fixed inset-y-0 left-0 hidden w-56 flex-col bg-[#171a30] p-3 text-[#a9aec4] md:flex">
        <div className="flex items-start gap-1 pb-5 pl-2 pt-3">
          <div className="min-w-0 flex-1"><LogoHorizontal escuro /></div>
          {!telaCheia && (
            <button onClick={() => { setMenuOculto((v) => !v); setMenuFlutuante(false) }} title={menuOculto ? 'Fixar o menu na tela' : 'Ocultar o menu lateral'} aria-label={menuOculto ? 'Fixar o menu' : 'Ocultar o menu'}
              className="botao -mr-1 mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-md text-[#7d83a3] hover:bg-white/10 hover:text-white">
              <svg aria-hidden width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{menuOculto ? <path d="M6 3.5 10.5 8 6 12.5" /> : <><rect x="2" y="2.5" width="12" height="11" rx="2" /><path d="M6 2.5v11M10.5 6 8.5 8l2 2" /></>}</svg>
            </button>
          )}
        </div>
        <nav className="menu-rolagem -mr-1 flex-1 overflow-y-auto pb-3 pr-1" aria-label="Menu principal">
          {diretor ? principais.map(([k, , l], n, arr) => (
            <button key={k} onClick={() => { setPage(k); setMenuFlutuante(false) }} aria-current={itemDoMenu(view) === k ? 'page' : undefined}
              className={'menu-item relative flex w-full items-center rounded-lg px-3 py-[7px] text-left text-[13.5px] ' + (n > 0 && grupoMenu(arr[n - 1][0]) !== grupoMenu(k) ? 'mt-3 ' : 'mt-0.5 ') + (itemDoMenu(view) === k ? 'menu-ativo bg-white/[0.08] font-medium text-white' : 'border-transparent text-[#a9aec4] hover:bg-white/[0.05] hover:text-white')}>
              {l}
            </button>
          )) : (<>
            {soMetas && botaoMenu(ITEM_METAS, false)}
            {(['atencao'] as const).map((k) => { const it = todos.find(([x]) => x === k); return it ? botaoMenu(it, false) : null })}
            {submenus.map((g) => {
              const aberto = g.k in manual ? manual[g.k] : g.itens.some(([k]) => k === itemDoMenu(view))
              return (
                <div key={g.k} className="mt-4 first:mt-0">
                  <button onClick={() => setManual((m) => ({ ...m, [g.k]: !aberto }))} aria-expanded={aberto}
                    className="menu-item flex w-full items-center justify-between rounded-md px-3 py-1 text-left text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[#6f7591] hover:text-[#c9cde0]">
                    <span>{g.t}</span><svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="transition-transform duration-150" style={{ transform: aberto ? 'rotate(90deg)' : undefined }}><path d="M3.5 2 6.5 5 3.5 8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                  {aberto && g.itens.map((it) => botaoMenu(it, true))}
                </div>
              )
            })}
            {todos.some(([k]) => k === 'importar') && <div className="mt-4">{botaoMenu(['importar', '', 'Importar bases'], false)}</div>}
          </>)}
          {diretor && (
            <div className="mt-4 border-t border-white/[0.07] pt-2">
              <button onClick={() => setAbreDemais((v) => !v)} aria-expanded={demaisAberto} className="menu-item flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13.5px] font-medium text-[#a9aec4] hover:bg-white/[0.05] hover:text-white">
                <span>Demais itens</span><span aria-hidden className="text-xs">{demaisAberto ? '▾' : '▸'}</span>
              </button>
              {demaisAberto && demais.map(([k, , l]) => (
                <button key={k} onClick={() => { setPage(k); setMenuFlutuante(false) }} aria-current={itemDoMenu(view) === k ? 'page' : undefined}
                  className={'menu-item relative mt-px flex w-full items-center rounded-lg py-[7px] pl-5 pr-3 text-left text-[13.5px] ' + (itemDoMenu(view) === k ? 'menu-ativo bg-white/[0.08] font-medium text-white' : 'border-transparent text-[#a9aec4] hover:bg-white/[0.05] hover:text-white')}>
                  {l}
                </button>
              ))}
            </div>
          )}
        </nav>
        {canSeeAdmin(profile.perfil) && !diretor && (
          <button onClick={() => { setPage('seguranca'); setMenuFlutuante(false) }} className={'menu-item mb-2 mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-[7px] text-left text-[13.5px] ' + (view === 'seguranca' ? 'bg-white/[0.08] font-medium text-white' : 'text-[#a9aec4] hover:bg-white/[0.05] hover:text-white')}><svg aria-hidden width="14" height="14" viewBox="0 0 16 16"><path d="M8 1.5 2.5 3.8v3.8c0 3.2 2.3 6 5.5 6.9 3.2-.9 5.5-3.7 5.5-6.9V3.8L8 1.5Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>Segurança</button>
        )}
        <div className="border-t border-white/[0.07] px-1 pt-3 text-xs">
          <div className="flex items-center gap-2.5 px-1">
            <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5b54c4] to-[#38337f] text-[11px] font-semibold text-white ring-1 ring-white/10">{profile.nome.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-white">{profile.nome}</span><span className="block truncate text-[11px] text-[#7d839e]" title="Identificador da versão publicada (confira se é o último commit do GitHub)">{PERFIL_LABEL[profile.perfil]} · v{typeof __APP_VERSAO__ === 'string' ? __APP_VERSAO__ : 'dev'}</span></span>
            <button onClick={signOut} title="Sair" aria-label="Sair" className="botao flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8d93ad] hover:bg-white/[0.06] hover:text-white">
              <svg aria-hidden width="15" height="15" viewBox="0 0 16 16"><path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10.5 11 13.5 8l-3-3M13.5 8H6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <div className={'mt-2.5 grid gap-1 ' + (podeVerComo ? 'grid-cols-2' : 'grid-cols-1')}>
            <button onClick={abrirNovidades} className="botao whitespace-nowrap rounded-md bg-white/[0.04] px-2 py-1.5 text-[12px] text-[#c9cde0] ring-1 ring-white/[0.06] hover:bg-white/[0.08] hover:text-white">✨ Novidades</button>
            {podeVerComo && <button onClick={abrirVerComo} className="botao truncate whitespace-nowrap rounded-md bg-white/[0.04] px-2 py-1.5 text-[12px] text-[#c9cde0] ring-1 ring-white/[0.06] hover:bg-white/[0.08] hover:text-white" title="Veja a plataforma exatamente como outra pessoa vê (somente visualização)">👁 {verComo ? 'Trocar' : 'Ver como'}</button>}
          </div>
        </div>
      </aside>

      <header className="app-menu flex items-center justify-between bg-[#171a30] px-4 py-2.5 text-[#c9cde0] md:hidden">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white"><LogoIcone size={26} className="shrink-0" /><span className="truncate">Atividades</span></span>
        <span className="flex shrink-0 items-center gap-3 whitespace-nowrap text-xs [&>button:hover]:text-white"><button onClick={abrirNovidades}>Novidades</button>{podeVerComo && <button onClick={abrirVerComo}>Ver como</button>}{canSeeAdmin(profile.perfil) && !diretor && <button onClick={() => setPage('seguranca')}>Segurança</button>}<button onClick={signOut}>Sair</button></span>
      </header>

      <main className="app-main px-3 pb-24 pt-4 md:ml-56 md:px-8 md:pb-10 md:pt-6"><div>
        {canAdmin(profile.perfil) && <AvisoCapacidade />}
        {view === 'atencao' && viewer && MOSTRAR_ATENCAO && <Atencao onNavigate={setPage} />}
        {ABAS[itemDoMenu(view)] && <AbasTela abas={ABAS[itemDoMenu(view)]} atual={view} onTrocar={setPage} />}
        {unificado ? (view === 'painel' || view === 'micro') && <TodoUnificado key={profile.id} onNavigate={setPage} telaInicial={view === 'micro' ? 'geral' : 'lista'} /> : view === 'painel' && <Painel onNavigate={setPage} />}
        {view === 'atas' && <Atas />}
        {view === 'micro' && !unificado && <Microentregas somenteAtividades />}
        {view === 'projetos' && <Projetos key="time" escopo="time" />}
        {view === 'projetos_rocco' && <Projetos key="rocco" escopo="rocco" />}
        {view === 'fixas' && lider && (
          <div className="space-y-4">
            <div><h1 className="text-xl font-semibold text-ink">Atividades dos guardiões</h1><p className="text-sm text-slate-500">Coloque, edite, pause ou retire as atividades fixas que aparecem no To do diário dos guardiões.</p></div>
            <AtividadesFixas soGuardioes />
          </div>
        )}
        {view === 'melhorias' && <Melhorias />}
        {view === 'backlog' && <Backlog onNavigate={setPage} />}
        {view === 'pareto' && <ParetoBacklog onNavigate={setPage} />}
        {view === 'importar' && canSeeAdmin(profile.perfil) && <ImportarBases onNavigate={setPage} />}
        {view === 'historico' && <Historico />}
        {view === 'lixeira' && <Lixeira />}
        {view === 'seguranca' && canSeeAdmin(profile.perfil) && <Seguranca />}
        {view === 'config' && <Configuracoes />}
        {view === 'equipe' && viewer && <Equipe />}
        {view === 'acessos' && canSeeAdmin(profile.perfil) && <Acessos />}
        {view === 'metas' && viewer && MOSTRAR_VALIDACAO_METAS && <ValidacaoMetas podeEditar={canAdmin(profile.perfil)} />}
        {view === 'cadmetas' && veMetas && <CadastroMetas />}
        {view === 'umaum' && gestor1a1 && <Jornada1a1 />}
        {view === 'minhajornada' && profile.perfil === 'analista' && <Jornada1a1 proprio />}
        {view === 'cockpit' && (viewer || profile.perfil === 'analista') && <Cockpit proprio={!viewer} />}
        {view === 'csat' && (viewer || profile.perfil === 'analista') && <CsatRocco onNavigate={setPage} />}
        {view === 'saude' && (viewer || profile.perfil === 'analista') && <Saude />}
        {view === 'semanal' && canSeeAdmin(profile.perfil) && <Semanal somenteLeitura={!canAdmin(profile.perfil)} />}
      </div></main>

      {!soMetas && <PostIt uid={profile.id} pendentes={ideias} onAbrirCaixa={() => setPage('painel')} />}
      {!verComo && !soMetas && <Novidades uid={profile.id} perfil={profile.perfil} admin={canAdmin(profile.perfil)} />}

      <nav className="app-menu fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-[#e4e7ee] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {items.map(([k, , l]) => (
          <button key={k} onClick={() => setPage(k)} className={'flex min-w-[76px] flex-1 flex-col items-center justify-center border-t-2 py-3 text-[11px] ' + (itemDoMenu(view) === k ? 'border-turq font-semibold text-ink' : 'border-transparent text-slate-500')}>
            {l.replace('Acesso da equipe', 'Acessos').replace('Gestão da equipe', 'Equipe').replace('Visão consolidada', 'Equipe').replace('Importar bases', 'Importar').replace('Status Rocco', 'Semanal').replace('C-SAT Rocco', 'C-SAT').replace('Índice de Saúde', 'Saúde').replace('Atividades dos guardiões', 'Guardiões')}
          </button>
        ))}
      </nav>
    </div>
  )
}

/** Abas no topo das telas que foram juntadas (Projetos: Time/Rocco · Chamados: Lista/Análise · Histórico: Histórico/Lixeira). */
function AbasTela({ abas, atual, onTrocar }: { abas: [string, string][]; atual: string; onTrocar: (k: string) => void }) {
  return (
    <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Visões desta tela">
      {abas.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={atual === k} onClick={() => onTrocar(k)}
          className={'rounded-md px-4 py-1.5 text-sm ' + (atual === k ? 'bg-white font-semibold text-ink shadow-sm' : 'text-slate-500 hover:text-ink')}>{l}</button>
      ))}
    </div>
  )
}
