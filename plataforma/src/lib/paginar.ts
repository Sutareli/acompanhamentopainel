/** O servidor devolve no máximo 1.000 linhas por consulta. Busca em páginas até acabar (a consulta precisa ter ordenação estável, ex.: .order('id')). */
export async function lerTudo<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const todas: T[] = []
  for (let de = 0; ; de += 1000) {
    const r = await consulta(de, de + 999)
    if (r.error) return { data: null, error: r.error }
    todas.push(...(r.data || []))
    if ((r.data?.length || 0) < 1000) return { data: todas, error: null }
  }
}
