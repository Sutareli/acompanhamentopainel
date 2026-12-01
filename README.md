
### C-SAT Rocco · reescrita nativa — Análise detalhada
Nova aba "Análise (nova)" (`plataforma/src/csat/ui/AnaliseNova.tsx`, cálculo em `src/csat/nativo/analise.ts`): distribuição das notas, por site, tipo de cliente, motivo, operação, categoria × sentimento e termos mais citados. Usa os filtros do "Painel (novo)". O botão "✓ Conferir cálculo novo" compara cada valor com a aba Análise Detalhada atual.

### C-SAT Rocco · reescrita nativa — Evolução
Nova aba "Evolução (nova)" (`src/csat/ui/EvolucaoNova.tsx`, cálculo em `src/csat/nativo/evolucao.ts`): leitura de tendência (inclinação, R², classificação), evolução semanal e mensal com teste de duas proporções, e categorias por semana. A conferência compara a aba Evolução e os dados dos gráficos (Calc).

### C-SAT Rocco · reescrita nativa — Comentários
Nova aba "Comentários (novo)" (`src/csat/ui/ComentariosNova.tsx`, cálculo em `src/csat/nativo/comentarios.ts`): os 60 comentários mais recentes do recorte, com filtros de categoria, sentimento e repetidos. A conferência compara com a aba Comentários atual (lendo os filtros F5–F7 dela).

### C-SAT Rocco · telas nativas como padrão
Painel, Análise detalhada, Evolução e Comentários agora abrem nas versões nativas (sem motor de planilha), conferidas contra a planilha com zero diferenças. As telas antigas continuam disponíveis só para administradores, na faixa "comparação". Base de dados, Hierarquia, Regras e Dicionário seguem como estão.
