import type { CsatRes, Resumo } from '../pages/Cockpit'

/**
 * Filtro "uma pessoa só" do Cockpit (para dar feedback com a tela aberta na frente da pessoa).
 * Com alguém escolhido, nada de outra pessoa pode chegar às abas: o recorte é feito aqui, antes de qualquer bloco ser desenhado.
 */
export function recortarPessoa(resumo: Resumo[], csat: CsatRes | null, id: string): { resumo: Resumo[]; csat: CsatRes | null } {
  if (!id) return { resumo, csat }
  const clientes = (csat?.clientes || []).filter((c) => c.analista_id === id)
  return {
    resumo: resumo.filter((r) => r.id === id),
    csat: csat && {
      geral: { n: clientes.reduce((a, c) => a + c.n, 0), prom: clientes.reduce((a, c) => a + c.prom, 0) },
      clientes,
      carteira_sem_resposta: csat.carteira_sem_resposta.filter((c) => c.analista_id === id),
    },
  }
}

/** Abas que comparam ou listam a equipe: somem enquanto uma pessoa está escolhida. */
export const ABAS_DA_EQUIPE = ['ranking', 'carteiras', 'jornadas']

/* A escolha vale enquanto a aba do navegador estiver aberta (sair do Cockpit e voltar não mostra a equipe de novo). */
const chave = (uid: string) => 'cockpit-pessoa:' + uid
export const lerPessoa = (uid: string) => { try { return sessionStorage.getItem(chave(uid)) || '' } catch { return '' } }
export const gravarPessoa = (uid: string, id: string) => { try { if (id) sessionStorage.setItem(chave(uid), id); else sessionStorage.removeItem(chave(uid)) } catch { /* sem storage */ } }
