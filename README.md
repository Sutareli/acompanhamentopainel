
### C-SAT Rocco · reescrita nativa — Análise detalhada
Nova aba "Análise (nova)" (`plataforma/src/csat/ui/AnaliseNova.tsx`, cálculo em `src/csat/nativo/analise.ts`): distribuição das notas, por site, tipo de cliente, motivo, operação, categoria × sentimento e termos mais citados. Usa os filtros do "Painel (novo)". O botão "✓ Conferir cálculo novo" compara cada valor com a aba Análise Detalhada atual.

### C-SAT Rocco · reescrita nativa — Evolução
Nova aba "Evolução (nova)" (`src/csat/ui/EvolucaoNova.tsx`, cálculo em `src/csat/nativo/evolucao.ts`): leitura de tendência (inclinação, R², classificação), evolução semanal e mensal com teste de duas proporções, e categorias por semana. A conferência compara a aba Evolução e os dados dos gráficos (Calc).

### C-SAT Rocco · reescrita nativa — Comentários
Nova aba "Comentários (novo)" (`src/csat/ui/ComentariosNova.tsx`, cálculo em `src/csat/nativo/comentarios.ts`): os 60 comentários mais recentes do recorte, com filtros de categoria, sentimento e repetidos. A conferência compara com a aba Comentários atual (lendo os filtros F5–F7 dela).

### C-SAT Rocco · telas nativas como padrão
Painel, Análise detalhada, Evolução e Comentários agora abrem nas versões nativas (sem motor de planilha), conferidas contra a planilha com zero diferenças. As telas antigas continuam disponíveis só para administradores, na faixa "comparação". Base de dados, Hierarquia, Regras e Dicionário seguem como estão.

### Plataforma mais leve (dez/2026)
Revisão de uso (11/11 a 16/12/2026) e limpeza do que ninguém usava. Só a tela mudou: nenhuma tabela ou coluna foi apagada no banco, e os dados antigos continuam lá.
- **Removidos da tela:** Imprevistos (e o KPI "Margem flexível restante" ligado a ele), Preparação para o próximo dia, o agrupamento de tarefas por "grupo", o campo "Com quem está agora" dos projetos, os comentários no detalhe da melhoria e os anexos de chamado. O detalhe do dia (visão de equipe) deixou de mostrar reuniões da agenda, imprevistos e preparação.
- **Telas juntadas em abas:** *Projetos* (abas Time e Rocco), *Chamados* (abas Lista e Análise, antes Correção/manutenção e Análise de chamados) e *Histórico* (abas Histórico e Lixeira). O menu do analista passou de 13 para 10 itens.
- **Na Gestão da equipe**, o quadro de projetos agrupa a carga pelo responsável.
- Tabelas sem uso (`block_templates`, `task_templates`, `app_settings`, `csat_quadro`, `backlog_chamados_anterior`, `activity_archive`, além de `agenda`, `imprevistos` e `ideas`) ficam para apagar depois de um backup.

### Índice de Saúde do ROCCO (dez/2026)
Nova tela **Índice de Saúde** (grupo Equipe; gestão vê todas as operações, o analista vê e registra as da carteira dele). Migração `063_indice_saude.sql` (já aplicada).
- Nota mensal de 0 a 100 por operação: Qualidade/assertividade 35%, Aderência 15%, C-SAT 20%, Chamados 20%, Engajamento 10%. Faixas verde ≥ 85, amarelo 70–84, vermelho < 70; componente abaixo de 50 limita ao amarelo; assertividade ≤ 85% é vermelho direto.
- C-SAT (Performance e Executiva, mínimo de 20 respostas por visão) e chamados (no prazo e reincidentes, sem expurgados, cancelados e improcedentes) vêm das bases da plataforma. Assertividade, aderência, engajamento, fase e observação são registrados pelo analista no botão **Registrar**.
- Mostra os últimos 3 meses, sinaliza operações candidatas à sustentação e sinais de volta ao Laboratório. Pesos e limites ficam em `src/lib/saude.ts` (testes em `tests/saude.test.ts`).
