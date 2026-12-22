/** Regras puras do modo "Ver como" (sem rede; testável em node). */
// Modo "Ver como": enquanto um gestor visualiza a plataforma como outra pessoa, nada é gravado no banco.
let somenteLeitura = false
export const estaSomenteLeitura = () => somenteLeitura
export const definirSomenteLeitura = (v: boolean) => { somenteLeitura = v }
export const MSG_SOMENTE_LEITURA = 'Modo "Ver como": somente visualização, nada foi salvo.'
/** RPCs que só consultam (liberadas no modo "Ver como"). */
const RPC_LEITURA = ['capacidade_status', 'cockpit_csat', 'cockpit_dias', 'cockpit_timeline', 'cockpit_calor', 'cockpit_uso', 'ranking_entregas', 'meu_ranking']
export function bloqueiaEscrita(method: string, href: string): boolean {
  if (!somenteLeitura) return false
  const m = method.toUpperCase()
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false
  if (/\/auth\/v1\/(token|logout)/.test(href)) return false   // renovar sessão / sair continuam funcionando
  const rpc = href.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)/i)
  if (rpc && RPC_LEITURA.includes(rpc[1])) return false
  return true
}
