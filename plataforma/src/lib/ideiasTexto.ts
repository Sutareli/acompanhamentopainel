/** Cada linha do post-it vira uma ideia (linhas vazias são ignoradas; até 500 caracteres cada). Sem dependências: usado nos testes. */
export function linhasDeIdeia(texto: string): string[] {
  return texto.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).map((l) => l.slice(0, 500))
}
