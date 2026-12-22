/**
 * Depois de uma publicação nova, uma aba que ficou aberta ainda aponta para arquivos da versão anterior,
 * que deixam de existir: abrir um módulo falha ("Failed to fetch dynamically imported module") e só o F5 resolvia.
 * Aqui a página se recarrega sozinha nesse caso, no máximo uma vez a cada 2 minutos (sem risco de laço).
 */
const CHAVE = 'recarregou-versao-nova'
export const ehArquivoDeVersaoAntiga = (msg: string) => /dynamically imported module|importing a module script failed|error loading dynamically|ChunkLoadError|Failed to fetch dynamically/i.test(msg)
export function recarregarParaVersaoNova(): boolean {
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) || 0)
    if (Date.now() - ultima < 120000) return false
    sessionStorage.setItem(CHAVE, String(Date.now()))
  } catch { /* sem sessionStorage: recarrega mesmo assim */ }
  window.location.reload()
  return true
}
export function instalarRecargaDeVersao() {
  window.addEventListener('vite:preloadError', (e) => { if (recarregarParaVersaoNova()) e.preventDefault() })
  window.addEventListener('unhandledrejection', (e) => { if (ehArquivoDeVersaoAntiga(String((e.reason as Error)?.message ?? e.reason))) recarregarParaVersaoNova() })
}
