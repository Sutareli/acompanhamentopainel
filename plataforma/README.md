# Gestão de atividades — Plataforma da equipe

Aplicação web multiusuário (React + TypeScript + Tailwind) com **Supabase** (banco Postgres, autenticação, Realtime, RLS) e hospedagem no **Cloudflare Pages** (plano gratuito). Fuso padrão: America/Fortaleza · datas DD/MM/AAAA · 24 h.

## Versão consolidada — o que este pacote contém

Tudo abaixo está **neste único pacote** (código + `supabase/001_schema.sql` completo para instalação nova + migrações 002–008 para quem já tem banco no ar):

1. Nome **Gestão de atividades** · perfis Diretor / Gerente / Analista Sr / Analista / Guardião · função de convite atualizada.
2. Botão **Limpar lista do dia** (desmarcar ou apagar) e aba **Histórico de atividades**.
3. **Sem cronômetro**; usuários novos começam **sem atividades** (o dia seguinte herda o último dia com tarefas).
4. Paleta roxa e nova tela de login.
5. **Melhorias** (em curso, a iniciar, prazos e resumo) e **Correção/manutenção** (antigo Backlog, com painel de status, visão detalhada, etapas, histórico e cálculo automático; resumo dos chamados da base).
6. **Análise de chamados** (análise dos chamados).
7. **Importar bases** (somente Analista Sr): chamados (alimenta Análise de chamados e Correção/manutenção) e projetos.
8. Menu: itens de backlog sempre por último (`… Jornadas da equipe · Melhorias · Correção/manutenção · Análise de chamados · Importar bases`).

| Migração | O que faz | Rodar se o banco já está no ar |
|---|---|---|
| 001 | instalação completa | **nunca** em banco existente |
| 002 | perfis novos, arquivo de atividades, limpar dia | uma vez (se ainda não rodou) |
| 003 | Melhorias e Correção/manutenção (backlog) | uma vez (se ainda não rodou) |
| 004 | etapas, histórico e cálculo automático | uma vez (se ainda não rodou) |
| 005 | base de chamados (Pareto) | uma vez (se ainda não rodou) |
| 007 | responsável e fase nos chamados (detalhamento “Quem é responsável” do Pareto) | uma vez, **depois** de 006, e reimporte a base de chamados |
| 008 → 027 | chamados alimentam o Backlog · data de conclusão/filtros · segurança · excluir projetos e usuários · **Lixeira de 48 h** · **agente de segurança** · **desempenho do RLS** · **Atas importantes** · **aviso de capacidade e arquivamento das atas** · **criticidade Recorrente** | **`008_a_039_tudo_junto.sql`**, uma vez, depois da 007 (quem já rodou até a 018 roda só `019_criticidade_recorrente.sql`; quem parou na 017 roda a 018 e a 019; quem parou na 015 roda `017_atas_arquivo.sql` e depois a 018); depois reimporte a base de chamados |
| 006 | Atividades futuras (por bloco) e Projetos macro/micro (“com quem está”) | uma vez (se ainda não rodou) |

**Atalho:** quem rodou só a 002 pode executar **`supabase/003_a_006_tudo_junto.sql`** (003 + 004 + 005 + 006 em um arquivo, uma única vez) em vez de rodar um por um.

## Perfis e permissões

| Perfil | Própria jornada | Ver jornadas de outros (somente leitura) | Visão consolidada | Gestão (equipe, convites, configurações globais, auditoria) | Microentregas |
|---|---|---|---|---|---|
| Diretor | editar | sim | sim | não | ver / criar / editar |
| Gerente | editar | sim | sim | não | ver / criar / editar |
| Analista Sr | editar | sim | sim | **sim** | ver / criar / editar |
| Analista | editar | não | não | não | ver / criar / editar |
| Guardião | editar | não | não | não | ver / criar / editar |

- As regras são aplicadas **no banco (RLS)**, não apenas na tela. Perfis com visão total só têm `SELECT` nas jornadas alheias; `INSERT/UPDATE/DELETE` só no que é do próprio usuário.
- Microentregas: todos os usuários ativos podem ver, criar e editar (regra original mantida). Não existe `DELETE`; histórico e auditoria são gravados por triggers. **Decisão sua:** para restringir, ajuste as policies `md_ins`/`md_upd` no SQL.

### Status das microentregas
Calculado a partir da distribuição numérica (a iniciar `a`, em andamento `e`, concluídas `c`, canceladas `x`; a soma nunca passa do total `q`):
- **Cancelado**: todas as unidades canceladas.
- **Concluído**: todas as unidades concluídas.
- **Concluído c/ cancelamentos**: nada a iniciar nem em andamento, com ao menos uma concluída e uma cancelada.
- **A iniciar**: nada em andamento nem concluído.
- **Em andamento**: qualquer outra situação.
- Atrasada: prazo vencido com unidades ainda abertas. % de conclusão = concluídas ÷ (total − canceladas).

---

## Nomes dos painéis (atualizado)
| Menu | Antes |
|---|---|
| **To do diário** | Atividades diárias |
| **Projetos e atividades** (lista com filtro Todos · **Projetos** · **Atividades**) | Projetos (com MacroProjetos e MicroProjetos) |
Dentro de “Projetos e atividades”, *Projeto* = antigo MacroProjeto e *Atividade* = antigo MicroProjeto. Nada muda no banco (`tipo_projeto` continua `macro`/`micro`). A importação por CSV aceita as palavras antigas e as novas na coluna de tipo.

## Gestão da equipe — filtro de período e tendência das atividades
- **Filtro de período** (De / Até, com atalhos *Este mês*, *Mês passado*, *Últimos 90 dias*): vale para **todos** os números, gráficos, contagens das abas, comparativo e CSV da tela. Você escolhe se o filtro usa o **prazo (data target)** ou a **data de cadastro**.
- **📈 Tendência das atividades**: mostra as demandas **mais registradas**, os registros por mês e um **resumo automático** calculado direto dos registros (sem IA e sem custo), conforme o período filtrado.

## To do diário (antigo “Painel”)
- A página **Painel** agora se chama **To do diário** (menu e título).
- Cada bloco tem **rolagem lateral** própria para a lista de tarefas (também nas atividades futuras e na transferência para amanhã): o card não estica mais com muitas tarefas.
- O texto de cada tarefa **quebra linha e aparece inteiro** dentro do card (Enter confirma a edição).
- O nome de cada bloco pode ser trocado pelo **✏️ ao lado do título** (ou por “Editar nome e duração”); vale também para os dias seguintes. Nomes longos quebram linha no título.

## Atividades futuras (To do diário)

Cada bloco do Painel tem o quadro **📅 Atividades futuras**: escreva a atividade e escolha uma data (a partir de amanhã). Ela fica guardada e **continua visível no bloco** (com a data / “amanhã”) mesmo depois de **Limpar lista do dia**. Quando a data chega, ao abrir o Painel ela entra **uma única vez** na lista do bloco, no fim, como uma tarefa normal (se a data passou com o sistema fechado, entra no próximo acesso). Depois de incorporada, limpar o dia a remove como qualquer tarefa, e ela **não é copiada** para o dia seguinte. Cada pessoa vê e altera só as suas; Diretor/Gerente/Analista Sr podem ler. A tabela é `atividades_futuras` (migração 006).

### Alterar para dia seguinte

No lugar da caixa de observações, cada bloco tem o botão **➡️ Alterar para dia seguinte**: abre a lista das tarefas **pendentes** do bloco, você marca as que quer e clica em **Transferir para amanhã**. Elas saem da lista de hoje (não pesam na execução do dia) e ficam no quadro de atividades futuras do mesmo bloco como “amanhã”, entrando sozinhas na lista de amanhã. Não exige migração nova (usa a tabela da 006). Observações já gravadas antes continuam no banco e aparecem como “Observação anterior” (somente leitura).

## Projetos (antes “Microentregas”)

O menu **Microentregas** agora se chama **Projetos** (a tabela no banco continua `microdeliveries`). No cadastro há o seletor **Projeto / Atividade**; Projeto tem ainda **Com quem está agora**. A lista tem filtro Todos · Projetos · Atividades. Projetos já existentes viram Atividade automaticamente. Em **Gestão da equipe** há a alternância **Consolidado · Projetos · Atividades**: consolidado traz o comparativo macro × micro e as contagens por pessoa; Projetos traz o quadro (projeto, responsável, com quem está, status, progresso, target) e “com quem estão os projetos em aberto”; Atividades mantém os gráficos anteriores.

### Chamados da base alimentam o Backlog (painel único) — migração 008

O painel **Status das Atividades** é único e passa a contar também os chamados da base. Ao importar a base (Importar bases), cada chamado **válido** (A iniciar, Em andamento, Suspenso ou Concluído; Cancelado e Improcedente ficam de fora) vira uma atividade do Backlog, marcada “Chamado”. Conversão de status: A iniciar → A Iniciar · Em andamento → Em andamento · Concluído → Concluído (100%) · Suspenso → Novo Prazo. Módulo = categoria; responsável = responsável ROCCO (ou a empresa); início = data de abertura.

Você segue alimentando normalmente (editar, prioridade, observações, etapas, histórico). **Ao reimportar a base nada é apagado nem duplicado**: chamados novos viram atividades novas e uma atividade existente só muda de status se o status do chamado **mudou na base** (e, se ela tiver etapas, o status continua vindo das etapas). Chamados que depois virarem Cancelado/Improcedente ou sumirem da base **não removem** a atividade (exclua à mão, se quiser). Como chamados não têm data de término, “% planejado” e Desempenho consideram só atividades com datas (o rodapé do painel mostra “base: N de M com datas”). A tabela mostra as atividades em aberto primeiro, tem filtro “Origem” e carrega 150 por vez (“Mostrar mais”). Editar um chamado-atividade exige ser quem importou, Diretor, Gerente ou Analista Sr. **Rode a migração 008 e reimporte a base** (a primeira importação cria uma atividade por chamado válido: com a sua planilha, 1.179).

- **Documentação anexa (migração 035):** no detalhe de cada projeto/atividade há o cartão *Documentação*, com **Anexar arquivo** (PDF, DOC ou DOCX, até 10 MB cada, até 30 por projeto; pode escolher vários de uma vez). O PDF costuma ser o formato mais leve. A lista mostra nome, tipo, tamanho, quem anexou e quando; **Baixar** gera um link temporário (1 minuto) e **remover** pede confirmação. Qualquer usuário ativo vê e anexa (mesma regra dos comentários); remove quem anexou ou o Analista Sr. Os arquivos ficam num bucket **privado** do Supabase Storage (`anexos-projetos`); o app confere a extensão, o tamanho e o conteúdo real do arquivo (um `.txt` renomeado para `.pdf` é recusado). Excluir o projeto apaga os registros dos anexos; o arquivo em si pode ser removido pelo Storage no painel do Supabase.

## Melhorias × Correção/manutenção (migração 020)

O antigo backlog foi dividido em dois menus (mesma tabela, coluna `tipo_backlog`):

- **Melhorias** — acompanha cada melhoria ao longo do **processo de 7 etapas**: 💡 **Ideia** → 🗳️ **Priorização** (reunião semanal: criticidade/prioridade) → 📝 **Especificação** → 🎫 **Chamado aberto** (data + nº do chamado) → 🛠️ **Desenvolvimento** (prazo de entrega, %, etapas) → 🧪 **Homologação** → ✅ **Produção**. Cada melhoria tem um **responsável (usuário da plataforma) desde a ideia** — obrigatório ao cadastrar, ajustável no cartão; o responsável também pode editar a melhoria. O desenvolvimento é sempre da mesma empresa, por isso não há responsável de desenvolvimento. Tela em **Quadro** (uma coluna por etapa) ou **Cartões**; contadores por etapa; alertas (prazo vencido, sem responsável, aguardando abertura de chamado, em desenvolvimento/homologação sem prazo); filtros por módulo, **responsável**, busca (inclui nº do chamado) e **Chamado aberto de/até**. Cada cartão mostra a linha do tempo das 7 etapas com a data de cada uma, há quanto tempo está na etapa atual e o botão **Avançar →**, que registra a próxima etapa com a data (priorização pede a criticidade, chamado o nº, desenvolvimento o prazo previsto). A edição traz a etapa atual e todas as datas; o histórico registra cada mudança de etapa. Com etapas (COMO?) cadastradas, o % vem delas e, ao concluí-las todas, a melhoria vai para **Homologação**; a entrada em **Produção** é sempre registrada à mão (Avançar). Na aba **📊 Visão gerencial** (para apresentar rápido): números-chave, funil, ritmo mensal, tempo médio entre cada etapa e ciclo completo, panorama por módulo, tabela do que está em desenvolvimento/homologação, **quadro por responsável**, filas e botão **Copiar resumo (texto)**.
- **Correção/manutenção** — tudo o que já existia (atividades manuais e as geradas pelos chamados). Nada foi apagado: as linhas atuais viram `correcao`.

**Importar a base de melhorias** (só Analista Sr): Importar bases → "3 · Base de melhorias" (CSV com ID;Módulo;Melhoria;Descrição;…;Prioridade;Status;10 PRIMEIRAS). Colunas **opcionais**: `RESPONSÁVEL` (nome igual ao de um usuário ativo da plataforma; sem correspondência, defina na tela), `DATA DE ABERTURA`, `Nº DO CHAMADO`, `DATA DA IDEIA`. Etapa inicial: Concluído → Produção · Em andamento → Desenvolvimento · A iniciar com chamado/data de abertura → Chamado aberto · A iniciar na lista "10 primeiras" → Priorização · demais → Ideia. Linhas "Cancelado" não entram; "VOLTAR À CAPA" é ignorada. **Reimportar** atualiza textos, prioridade e posição, mas **não desfaz** etapa, datas, prazo, % nem responsável definidos no sistema (a base só faz a melhoria avançar de status).

**Migração:** quem já rodou até a 019 executa `020_melhorias_e_correcao.sql` e depois `021_melhorias_data_abertura.sql` (a 021 pode ser rodada de novo sem problema, mesmo que uma versão anterior já tenha sido aplicada (as etapas antigas "Aplicada" viram "Produção")). O arquivo `008_a_039_tudo_junto.sql` reúne tudo.

**Sem etapas “COMO?” nas Melhorias (migração 023):** o andamento (%) agora acompanha a etapa do funil — Ideia 0% · Priorização 17% · Especificação 33% · Chamado aberto 50% · Desenvolvimento 67% · Homologação 83% · Produção 100% — e não é mais digitado. A tela de detalhe das melhorias não mostra mais as etapas “COMO?” (as já cadastradas ficam guardadas no banco, sem efeito no status/%). A **Correção/manutenção** continua com etapas e % calculado por elas. Quem já rodou até a 022 executa apenas `023_melhorias_andamento_pela_etapa.sql`.

**Visão Analítico:** terceira aba em Melhorias, com uma tabela de todas as ideias (etapa, responsável, todas as datas, prazo, nº do chamado, SLA), filtros, ordenação por coluna e exportação CSV da lista filtrada. O Analista Sr tem o botão **Excluir** em cada linha (a exclusão remove também etapas e histórico e fica 48 h na Lixeira).

**SLA por melhoria (migração 022):** cada ideia tem o seu SLA: *Chamado aberto → Desenvolvimento* (padrão **3 dias úteis**, contados da abertura do chamado) e *Desenvolvimento → Homologação* (padrão **15 dias corridos**, contados do início do desenvolvimento). Passou do prazo sem avançar de etapa, a melhoria aparece com **⏱ SLA vencido** (selo no cartão, chip de filtro, Visão gerencial e CSV). O SLA é separado do *prazo de entrega*. Só **Analista Sr e Gerente** alteram o SLA (campos no formulário de edição da melhoria; a regra é imposta no banco por trigger). Dias úteis = segunda a sexta; **feriados não são descontados**. Quem já rodou a 021 executa apenas `022_sla_melhorias.sql` (pode ser repetida).

## Correção/manutenção (atividades, etapas e histórico)

Menu **Correção/manutenção**, visível a todos os perfis.

- **Tela principal:** painel **Status das Atividades** (rosca com total no centro, tabela Atrasado / Novo Prazo / Em andamento / A Iniciar / Concluído com % e quantidade, e **Análise de Desempenho**: Desempenho, % Planejado, % Realizado), lista das últimas mudanças de status e a tabela de atividades com filtros. Clicar num status do painel filtra a tabela.
- **Visão detalhada (clique na atividade):** painel **Status das Etapas**, descrição/objetivo/AS IS–TO BE, tabela de etapas (COMO? / responsável / início / término / novo prazo / prazo realizado / % concluído / % planejado / status / observações) e **Histórico de alterações** (quem mudou, quando, de→para; filtros por tipo e por etapa).
- **Cálculo automático:** quando a atividade tem etapas, o status e o % dela são calculados pelas etapas (todas concluídas → Concluído; alguma Atrasada → Atrasado; alguma Novo Prazo → Novo Prazo; alguma em andamento/concluída → Em andamento; senão A Iniciar; % = média). Nesse caso o status/% da atividade ficam bloqueados para edição manual (o banco também impede).
- **Planejado** = parte do prazo (início → novo prazo ou término) já decorrida hoje. **Desempenho** = % realizado ÷ % planejado (ex.: 0,60). O status é informado manualmente; o selo "prazo vencido" é só um aviso calculado pela data.

| Ação | Quem pode (garantido pelo RLS) |
|---|---|
| Ver atividades, etapas e histórico | todos os usuários ativos |
| Cadastrar atividade | todos os usuários ativos |
| Editar atividade / criar, editar e excluir etapas | quem cadastrou a atividade, e Diretor, Gerente e Analista Sr |
| Excluir atividade | somente Analista Sr |
| Histórico | gravado só pelo banco (ninguém edita) |

Regras: `Concluído` exige 100%; término não pode ser anterior ao início; novo prazo ≥ término; prioridade 1 = mais alta. O histórico **só registra a partir da execução da migração 004** (o que aconteceu antes não existe).

**Para quem já tem o banco no ar:** no SQL Editor rode, nesta ordem, `supabase/003_backlog_melhorias.sql` (se ainda não rodou) e depois `supabase/004_backlog_etapas_historico.sql`; em seguida faça o push desta versão. Instalação nova: só o `001`, que já inclui tudo. A função de convite não muda.


### Filtros de data no Backlog — migração 009
Nas telas **Melhorias** e **Correção/manutenção** há dois filtros de período (de/até): **Criação/início** (campo *data de início* da atividade; nos chamados, a data do **mês de referência** — MÊS_REF + DIA + ANO_REF —, o que corrige datas digitadas com o mês errado) e **Finalização** (data em que a atividade foi concluída). Os filtros ficam no **topo da página** e, ao abrir, já vêm com o **mês vigente** em Criação/início (botões “Mês atual” e “Todo o período”). Os filtros de data valem para o painel “Status das Atividades” e para a tabela.
- A migração `009_data_conclusao.sql` cria a coluna `data_conclusao`: ela é preenchida sozinha quando a atividade passa a *Concluído* e limpa se for reaberta; também pode ser editada no formulário. As atividades já concluídas são preenchidas pelo histórico (ou pela data da última atualização).
- **Chamados da base não têm data de finalização** (a planilha não traz essa coluna), então não aparecem quando o filtro de finalização está ativo, a menos que a data seja informada na atividade.
- Ordem: execute a 009 depois da 008. Instalação nova: apenas o `001_schema.sql`.

## Recuperação de senha e convite

- **Mensagens claras:** se o link do e-mail estiver expirado, já usado ou substituído por um pedido mais novo, a tela abre em *Recuperar senha* com o aviso "Este link expirou ou já foi usado…" (antes caía no login sem explicar). Isso acontece porque cada novo pedido de reset invalida o link anterior e o link vale 1 hora.
- **Ver a senha:** nos campos de senha (login e definição de senha) há o botão do olho para mostrar/ocultar o que foi digitado.
- **Anti-clique repetido:** depois de enviar o pedido, o botão fica bloqueado por 60 s, para a pessoa não invalidar o próprio link pedindo de novo.
- **Link à prova de antivírus:** o app aceita `?token_hash=…&type=recovery|invite` (tela *Continuar* que só valida o link quando a pessoa clica). Modelo de e-mail e passo a passo em `docs/email-redefinir-senha.md`. O link padrão antigo continua funcionando.

## Análise de chamados (análise dos chamados)

Menu **Análise de chamados** (os itens de backlog ficam sempre por último no menu), com a visão da planilha "Análise de backlog": filtros de **mês** e **tipo**; KPIs (total de chamados, no prazo e %, tipos, subcategorias) com comparação ao mês anterior; **Pareto por tipo** e **por subcategoria** (barras + % acumulado + linha de 80%); chamados por dia; rosquinhas de categoria e de tipo; lista dos chamados (clique numa barra de subcategoria para listar só os dela) e exportação CSV.

- **Quem vê:** todos os usuários ativos. **Quem importa:** somente o Analista Sr, na janela **Importar bases** (ver abaixo). A mesma base alimenta a Análise de chamados e o card "Chamados da base" dentro de Correção/manutenção.
- **Cards clicáveis:** Total, No prazo, Fora do prazo (atrasados) e Pendentes abrem a lista dos chamados (com busca e CSV); as barras do Resumo do mês também.
- **Regras iguais às da planilha:** o mês e o dia vêm de MÊS_REF/DIA/ANO_REF; "no prazo" = `TRATADO DENTRO DO PRAZO?` = "Dentro do prazo"; tipos que só mudam de maiúsculas/minúsculas (CONFIGURAÇÃO × Configuração) são somados; chamados sem subcategoria não entram no Pareto de subcategoria (a página avisa quantos são).
- **Filtro de tipo:** vale para tudo, exceto o Pareto de tipo (que é onde se escolhe). Na planilha o tipo só afetava a subcategoria; aqui também afeta KPIs e rosquinhas.

**Para quem já tem o banco no ar:** rode no SQL Editor `supabase/005_pareto_backlog_chamados.sql` (depois da 003 e 004), faça o push da versão e importe o CSV. Instalação nova: só o `001`.

---

### Quem é responsável pelos chamados (Análise de chamados)

Cartão com Almawave / Almaviva / Outros (empresa responsável). **Os números acompanham os filtros do Pareto** (mês, tipo e subcategoria selecionada): total de chamados e **abertos** (A iniciar + Em andamento + Suspenso; Concluído, Cancelado e Improcedente ficam fora). Clique no cartão (ou em “Ver detalhamento”) para abrir a janela, com abas Abertos · Todos do filtro, filtro por empresa, indicadores (chamados, abertos, % no prazo, idade média e mais antigo) e gráficos correlacionados: **Categoria × empresa**, **Responsável ROCCO × status**, **Pareto de subcategoria**, **idade dos abertos** e **fase**. Os gráficos se filtram entre si (clique em uma categoria, pessoa ou subcategoria) e a lista de chamados abaixo acompanha, com exportação CSV. Requer a migração 007 e reimportar a base (o CSV `modelos/chamados_backlog_import.csv` já vem com as colunas novas). A empresa vem da coluna “Empresa Responsável” da planilha; não é recalculada. **Se aparecer o aviso “base não traz as colunas de responsável”:** quase sempre a migração 007 não foi executada (sem ela o banco descarta os campos em silêncio). A tela de importação agora confere isso ao terminar e mostra a mensagem certa; a pré-visualização do arquivo informa quantos chamados têm empresa e responsável ROCCO.

- **Pareto comparativo:** nos cartões *Tipo de chamado* e *Subcategoria de chamado* há o alternador **Mês selecionado / Comparar com mês anterior**. A segunda opção mostra um pareto com duas colunas por categoria (mês anterior em cinza, mês atual em roxo), na ordem do mês atual, com a variação embaixo do nome (▲ vermelho = mais chamados, ▼ verde = menos) e a linha de % acumulado do mês atual. No mês corrente o mês anterior é cortado no mesmo dia, para não comparar mês parcial com mês cheio. Respeita os filtros de quinzena, responsável e tipo (o pareto de tipo não aplica o filtro de tipo, como já era). Não aparece com o filtro de semana ou sem mês anterior. Clicar numa barra continua filtrando/listando.
- Os gráficos *Evolução mês a mês — principais subcategorias* e *Distribuição de chamados por dia* foram retirados. Com o filtro de mês em *Todos* continua o cartão *Chamados por mês*.

## Importar bases (somente Analista Sr)

Menu **Importar bases** — aparece só para o Analista Sr (e a trava real está no banco). Duas cargas, ambas por CSV (Excel: *Salvar como → CSV UTF-8*; separador `;` ou `,`; a codificação "ANSI" também é aceita):

1. **Base de chamados do backlog** — aba `base` da planilha de análise. **Substitui toda a base** (operação única no banco: se der erro, a base atual é mantida). Cabeçalhos lidos: ID, DATA IDENTIFICAÇÃO, CATEGORIA, SUBCATEGORIA, TIPO, ITEM - SINTOMA, SISTEMA OFENSOR, CLIENTE, SITE, STATUS, TRATADO DENTRO DO PRAZO?, MÊS_REF, DIA, ANO_REF e, para o detalhamento de responsáveis, RESPONSÁVEL, EMPRESA RESPONSÁVEL (ou “Empresa Responsável”), RESPONSÁVEL ROCCO e FASE (as demais colunas são ignoradas). O arquivo `modelos/chamados_backlog_import.csv` já vem pronto com os dados da sua planilha (e `modelos/modelo-projetos.csv` é o modelo de projetos).
2. **Projetos (macro e micro)** — **adiciona** em lote, sem apagar as existentes. Use o botão "Baixar modelo CSV". Colunas: DEMANDA, RESPONSÁVEL (e-mail ou nome exato de usuário ativo), CRITICIDADE (alta/média/baixa), DATA TARGET (dd/mm/aaaa), QUANTIDADE, A INICIAR, EM ANDAMENTO, CONCLUÍDO, CANCELADO, RESUMO, OBSERVAÇÕES, TIPO (`macro` ou `micro`; vazio = micro) e COM QUEM ESTÁ (só para macro; opcional). Sem distribuição, tudo entra como "a iniciar". A soma dos status deve igualar a quantidade. Se **qualquer** linha tiver erro, nada é importado e a tela lista as linhas com problema. Linhas iguais às já cadastradas (mesma demanda + responsável + data target) são puladas, então reimportar o mesmo arquivo não duplica. O histórico de criação é gravado como no cadastro manual.

## Atualizando um banco que JÁ está no ar (versão anterior → esta)

Passo 2 abaixo é o da versão que renomeou os perfis; **se o seu banco já tem a 002, pule para a tabela da seção "Versão consolidada" e rode o que falta (003 a 006, ou o atalho `003_a_006_tudo_junto.sql`)** (tabela da seção "Versão consolidada"). Faça nesta ordem:

1. **Backup** (veja "Backup e recuperação" abaixo) — recomendado antes de mexer no banco.
2. **Supabase → SQL Editor**: cole e execute **`supabase/002_migracao_perfis_e_historico.sql`** (uma única vez). Ele converte `chefe_do_chefe → diretor`, `chefe → gerente`, `gestor → analista_sr`, atualiza as funções do RLS e cria o arquivo de atividades. **Não** reexecute o `001`.
3. **Publique a função de convite de novo** (ela passou a validar os novos perfis; sem isso, convidar usuários falha):
   `supabase functions deploy invite-user`
4. **GitHub**: faça commit/push desta versão. O Cloudflare Pages faz o deploy sozinho.
5. Entre na plataforma e confira: o seu usuário deve aparecer como **Analista Sr** e a tela "Gestão da equipe" continua disponível.

⚠️ Entre os passos 2 e 4, a versão antiga do site (que ainda procura "gestor") fica sem as telas de equipe por alguns minutos. Execute-os em sequência.
Instalação nova: ignore esta seção e use só o `001`.

---

## Implantação — passo a passo (nesta ordem)

### 1. Criar o projeto no Supabase
1. Em supabase.com crie um projeto (plano Free). Guarde a senha do banco.
2. **Authentication → Providers → Email**: mantenha e-mail/senha; **desative "Allow new users to sign up"** (acesso somente por convite).

### 2. Executar o SQL
**SQL Editor** → cole e execute `supabase/001_schema.sql` inteiro (instalação nova; já inclui tudo da migração 002) (tabelas, triggers, funções, RLS, views, Realtime).

### 3. Variáveis de ambiente (local)
Copie `.env.example` para `.env` e preencha com **Project Settings → API**:
```
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=chave "anon / public"
```
**Nunca** use a `service_role` no front-end. Ela só existe dentro da Edge Function (servidor do Supabase). Teste local: `npm install && npm run dev`.

### 4. Criar o repositório no GitHub
```
git init && git add . && git commit -m "Plataforma Jornada"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/SEU-REPO.git
git push -u origin main
```
O `.gitignore` já exclui `.env`. Repositório privado é recomendado.

### 5. Publicar no Cloudflare Pages (gratuito)
1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → escolha o repositório.
2. Configuração de build:
   - Framework preset: **React (Vite)**
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Versão do Node: lida do arquivo `.node-version` (22). Se necessário, defina `NODE_VERSION=22` em variáveis.
3. **Environment variables** (Production **e** Preview): `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. São lidas **na hora do build**: se mudar, faça novo deploy.
4. **Save and Deploy**. Você receberá `https://SEU-APP.pages.dev` (HTTPS automático).
5. Domínio próprio (opcional): projeto → **Custom domains → Set up a domain**; o certificado HTTPS é emitido automaticamente.

Observações Cloudflare:
- **Rotas/SPA**: o app navega por estado (sem router) e o Pages serve `index.html` como fallback automaticamente (não há `404.html`); por isso não é necessário `_redirects`.
- **Cabeçalhos de segurança** (CSP etc.): `public/_headers`. A CSP permite apenas o próprio site e `*.supabase.co` (HTTP e WebSocket). Se algo for bloqueado, veja o console do navegador e ajuste `connect-src`.
- **Workers não são necessários**: convites usam Edge Function do Supabase (plano gratuito).

### 6. Autenticação e URLs de redirecionamento
No Supabase → **Authentication → URL Configuration**:
- **Site URL**: `https://SEU-APP.pages.dev` (ou seu domínio próprio).
- **Redirect URLs**: inclua o mesmo endereço (e o domínio próprio, se houver). Previews do Cloudflare (`https://*.SEU-APP.pages.dev`) só entram se você quiser testá-los.
Isso garante que convites e recuperação de senha voltem para o site correto.

### 7. Publicar a função de convite
Com a CLI do Supabase (`supabase login`, `supabase link --project-ref SEU-REF`):
```
supabase functions deploy invite-user
supabase secrets set SITE_URL=https://SEU-APP.pages.dev
supabase secrets set ALLOWED_ORIGINS=https://SEU-APP.pages.dev,https://seu-dominio.com.br
```
(`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já são fornecidos pelo Supabase à função.) Só Analistas Sr ativos conseguem convidar.

### 8. Criar usuários e definir perfis
1. **Primeiro Analista Sr** (você): em Authentication → Users → **Add user** (ou Invite) com seu e-mail; depois, no SQL Editor:
   ```sql
   update public.profiles set perfil = 'analista_sr' where email = 'seu@email.com';
   ```
2. Entre na plataforma; em **Gestão da equipe → Usuários** convide os demais escolhendo o perfil (Diretor, Gerente, Analista Sr, Analista, Guardião).
3. Cada convidado define a senha pelo link do e-mail. Recuperação de senha: "Esqueci minha senha" na tela de login.

> **Primeiro acesso de cada pessoa:** a jornada nasce com os 5 blocos e **nenhuma atividade** — cada um cria a própria lista. Nos dias seguintes, a lista é copiada do último dia que teve tarefas.

> **Logo na tela de login (opcional):** coloque um arquivo `logo.png` (fundo transparente, ~400 px de altura) na pasta `public/` e faça o deploy; ele aparece no topo do login no lugar do emblema padrão. Use apenas imagens que você tenha direito de usar.

### 9. Migrar dados do painel antigo
Cada pessoa, em **Configurações**, importa o JSON de backup do painel antigo. A importação **nunca sobrescreve** dados existentes.

---

## Backup e recuperação
- **Backup lógico** (CLI do Supabase; use a string de conexão em Project Settings → Database — se sua rede não tem IPv6, use o *Session pooler*):
  ```
  supabase db dump --db-url "postgresql://..." -f backup_schema.sql
  supabase db dump --db-url "postgresql://..." -f backup_dados.sql --data-only
  ```
  Guarde fora do Supabase e fora do repositório (contêm dados pessoais).
- **O plano Free não garante backups gerenciados**: agende o dump (por exemplo, semanal).
- **Restauração**: em um projeto novo, execute `supabase/001_schema.sql`, depois aplique `backup_dados.sql` (`psql "<conexão>" -f backup_dados.sql`). Usuários de `auth.users` não vêm no dump de `public`: recrie/convide as pessoas e reatribua os perfis (ou inclua o schema `auth` no dump, ciente das limitações).
- **Backup individual**: Configurações → exportar JSON.
- Exportações CSV em Histórico e Gestão da equipe.

---

## O que foi e o que NÃO foi testado

**Executado de fato (ambiente de desenvolvimento):**
- SQL completo carregado em um Postgres temporário; testes de RLS com os 5 perfis (visão de todas as jornadas × só a própria; escrita em dados de terceiros bloqueada; só Analista Sr altera perfis e lê auditoria; microentregas sem DELETE; triggers de histórico/auditoria; soma inválida bloqueada).
- Regra de status testada em 125 combinações, SQL × TypeScript idênticos.
- Checagem de tipos (`tsc`) do código-fonte contra *stubs* das bibliotecas; bundle com esbuild e renderização do menu por perfil (no servidor, com Supabase simulado).
- Varredura: nenhuma `service_role` em `src/`; somente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`; `.env` ignorado pelo Git.

- (Versão atual) Migração 002 aplicada sobre uma cópia do esquema anterior com usuários nos perfis antigos: perfis convertidos corretamente; e o `001` novo carregado do zero. Nos dois bancos: visão de todas as jornadas só para Diretor/Gerente/Analista Sr (Analista e Guardião veem apenas a própria), escrita em dado alheio bloqueada, só Analista Sr altera perfis, `dia_limpar` (desmarcar/apagar) arquiva as concluídas e não funciona no dia de outra pessoa, `v_atividades` respeita o RLS.
- (Versão atual) `tsc` contra stubs, bundle esbuild e prévia no Chromium com banco simulado: sem cronômetro, diálogo de confirmação, aba Histórico de atividades e menus por perfil.

- (Versão atual) Esquema: o `001` novo e a cadeia `001 antigo → 002 → 003 → 004 → 005` produzem catálogos **idênticos** (444 linhas de tabelas, colunas, funções, políticas, gatilhos e restrições comparadas). Função `chamados_substituir`: Analista comum barrado, escrita direta barrada pelo RLS, substituição atômica (falha mantém a base), Analista Sr importa.
- (Versão atual) Prévia no Chromium com banco simulado: Backlog (painel, detalhe, etapas, histórico), Pareto (números conferidos contra a planilha de origem: 133 chamados/109 no prazo em outubro), Importar bases (modelo CSV, arquivo com erros bloqueado, importação, reimportação sem duplicar, chamados via nova janela), menus por perfil e celular.
- O leitor de CSV (aspas, quebras de linha, `;`/`,`, datas dd/mm/aaaa e número de série do Excel) foi exercitado com a base real de 1.226 linhas.

- (Versão atual) Migração 006: cadeia `001 antigo → 002 → 003_a_006` e `001` novo produzem catálogos **idênticos** (472 linhas). Testado no Postgres: `futuras_incorporar` (incorpora vencidas e de hoje uma única vez, 2ª chamada devolve 0, data futura recusada), limpar dia não apaga futuras pendentes, RLS (não cria em nome de terceiro, outro usuário não apaga nem altera), Projeto com “com quem”, “com quem” inativo e tipo inválido recusados, histórico das mudanças de tipo/com quem, `com_quem_nome` na visão.
- (Versão atual) Prévia no Chromium: quadro de atividades futuras por bloco (permanece após limpar; incorporação de vencida), Projetos (filtro, seletor de tipo, “com quem”), Gestão da equipe nas 3 visões, painel de status executivo, Pareto com “Tipo de chamado” em largura total. Sem erros de console.

- (Versão atual) Prévia no Chromium: “Alterar para dia seguinte” (seleção de 2 tarefas, bloco de 7 para 5 tarefas, aparecem como “amanhã” nas futuras do bloco).

- (Versão atual) Migração 007: `001` novo e `001 anterior → 007` com mesmas colunas e mesma função (`chamados_substituir`, grants idênticos); importação com os 4 campos novos gravada e lida. Prévia no Chromium com a base real: 19 abertos (18 Almawave, 1 Almaviva), janela de detalhamento, filtros por empresa e pessoa.

- (Versão atual) Migração 008: `001` novo e `001 anterior → 008` com colunas, índices, constraints e funções idênticos. Testado no Postgres com os 1.226 chamados reais: 1.179 atividades (1.160 Concluído, 9 A Iniciar, 2 Em andamento, 8 Novo Prazo); reimportação sem duplicar; edições e etapas preservadas; mudança de status na base aplicada; usuário comum não importa. Prévia no Chromium: painel único com 1.186 atividades.

**NÃO executado (precisa de internet/credenciais — faça você):**
- `npm install`, `npm run typecheck` e `npm run build` reais (o ambiente de validação não tinha acesso ao npm). Rode-os antes do primeiro deploy; se `tsc` apontar algo, é ajuste pontual.
- Não há `package-lock.json`: o primeiro `npm install` o gera — faça commit dele.
- Teste contra Supabase real (Auth, convites, e-mails, Realtime, Edge Function) e deploy real no Cloudflare Pages.
- Teste no navegador, incluindo se a CSP em `_headers` bloqueia algo.

## Passos manuais que ficam com você
Criar projetos Supabase/GitHub/Cloudflare; executar o SQL; definir variáveis; configurar Site URL e Redirect URLs; publicar a função e seus secrets; promover o primeiro Analista Sr; convidar a equipe; agendar backups; rodar `npm install/typecheck/build` e fazer o primeiro teste ponta a ponta.

## Identidade visual (logo)
O logo (anel de progresso com “check”) aparece no menu lateral, no cabeçalho do celular, na tela de login e como ícone da aba (`public/favicon.svg`). O componente é `src/components/Logo.tsx`; os arquivos PNG/SVG para outros usos (apresentações, e-mail) estão em `public/logo/`.

## Filtros de quinzena e semana no Análise de chamados
Ao escolher um mês, aparecem os filtros **Quinzena** (1ª = dias 1–15; 2ª = dia 16 até o fim) e **Semana** (S1, S2… de segunda a domingo; a primeira e a última podem ser parciais). Os dois se combinam com Mês e Tipo e valem para os indicadores, gráficos, detalhamento “Quem é responsável”, lista e CSV. A comparação com o mês anterior usa a mesma quinzena; com semana filtrada, não há comparação.

## Segurança — checkup e boas práticas
**Corrigido no checkup (migração 010 + código):**
- Funções do banco não ficam mais executáveis por visitantes sem login (`anon`/PUBLIC); funções internas (gatilhos e a sincronização de chamados) saíram da API; todas fixam `search_path`.
- `origem`, `chamado_chave` e `chamado_status` do Backlog só são gravadas pela sincronização de chamados (um usuário não consegue forjar nem alterar). `criado_por` dos Projetos não pode ser reescrito.
- Exportações CSV protegidas contra **injeção de fórmulas** (células iniciadas por `=`, `+`, `@` ou `-` viram texto).
- Importação de CSV limitada a 15 MB; senha nova com mínimo de 10 caracteres, com letras e números.
- Cabeçalhos HTTP: HSTS, COOP/CORP, `object-src 'none'` e `upgrade-insecure-requests` (somados ao CSP, X-Frame-Options e Referrer-Policy já existentes).
- Função `invite-user`: biblioteca com versão fixa, CORS nunca `*` (usa `ALLOWED_ORIGINS`/`SITE_URL`), validação de e-mail/nome e mensagens de erro sem detalhes internos.

**Já estava correto:** RLS ativo em todas as tabelas (sem acesso para `anon`); views com `security_invoker`; perfil nunca vem do cliente; chave `service_role` só na Edge Function; escritas sensíveis (importar chamados, administrar usuários) exclusivas do Analista Sr; trilha de auditoria.

**Confira no painel do Supabase (não dá para forçar por código):**
1. **Authentication → Providers → Email → "Allow new users to sign up" DESLIGADO.** Perfis novos nascem ativos; com cadastro aberto, qualquer pessoa entraria.
2. **Authentication → Password**: mínimo de 10 caracteres e, se o plano permitir, "Leaked password protection". Ative MFA para o Analista Sr se disponível.
3. **Authentication → URL Configuration**: Site URL e Redirect URLs apenas com o domínio do app.
4. Secrets da função: `ALLOWED_ORIGINS` e `SITE_URL` definidos. Rotacione a `service_role` se ela já foi exposta alguma vez.
5. Ative backups (Database → Backups) e revise a lista de usuários ativos periodicamente (desative quem saiu da equipe em Configurações).

## Janelas de confirmação próprias
Todas as confirmações de exclusão (reunião, imprevisto, ideia, atividade e etapa do Backlog) usam a janela da plataforma (`src/components/Confirm.tsx`, função `confirmar({...})`) no lugar do pop-up nativo do navegador: título, mensagem, botão vermelho para ações destrutivas, **Esc** cancela e o foco fica preso na janela. Para novas confirmações: `if (await confirmar({ titulo, mensagem, confirmar: 'Excluir', perigo: true })) { … }`.

## Excluir projetos e usuários (migração 011)
- **Projetos:** botão **Excluir** na lista (aparece para quem criou o projeto e para o Analista Sr). Vai para a **Lixeira por 48 h** (veja abaixo). Para apenas encerrar sem apagar, marque as unidades como canceladas.
- **Usuários:** botão **Excluir** em *Gestão da equipe → Usuários* (somente Analista Sr). Bloqueia o acesso na hora e fica na **Lixeira por 48 h**; passado o prazo, a conta e os dados pessoais (jornadas, agenda, ideias, modelos) são apagados. Não permite excluir a si mesmo. Para saídas temporárias, use **desativar**.
- A exclusão de usuário é feita por uma função do banco (`usuario_excluir`), sem precisar publicar nova Edge Function.


## Lixeira de 48 horas (migração 012)
- Menu **🗑️ Lixeira**. Tudo o que for excluído (projetos com histórico, atividades do Backlog com etapas, etapas, ideias, reuniões, imprevistos) é copiado para a lixeira e pode ser **restaurado por 48 horas**. Cada pessoa vê o que excluiu; o Analista Sr vê tudo e também pode **Remover** definitivamente na hora.
- Usuários excluídos aparecem só para o Analista Sr, em “Usuários excluídos”: **Restaurar** devolve o acesso e os dados. Depois de 48 h a conta é apagada de vez; **até lá o e-mail continua reservado** (não dá para convidá-lo de novo).
- A limpeza do que venceu acontece ao abrir a Lixeira e na verificação semanal de segurança.
- Ao restaurar uma etapa cuja atividade também foi excluída, restaure primeiro a atividade.

## Verificação de segurança (migração 013)
**Como funciona:** a função do banco `seguranca_verificar` confere RLS ligado, views com `security_invoker`, permissões de visitante (anon), funções abertas, etc., corrige sozinha o que é seguro corrigir e lista o que precisa da sua decisão. Roda no botão **Verificar agora** e (opcional) por agendamento semanal.

**Onde ver:** botão **🛡️ Segurança**, no fim do menu, só para o Analista Sr (no celular, o escudo no topo). Mostra falhas encontradas, corrigidas, pendentes e histórico. **Não usa IA** (a função antiga `agente-seguranca` foi removida do projeto).

## Teste de carga (10 usuários simultâneos) e desempenho — migração 014
**O que foi medido** (Postgres local com o `001_schema.sql`, as mesmas regras de acesso (RLS) e views; 10 usuários com 1 ano de uso cada: 75 mil tarefas, 2,5 mil registros de agenda, 1.226 chamados → ~1.180 atividades de Backlog, 600 etapas):
- **Uso normal** (cada usuário faz 1 ação a cada ~3 s; mistura de abrir telas e editar): 305 operações, 0 erros, **p95 = 12 ms**, pior caso 33 ms.
- **Estresse** (10 usuários sem pausa, 60 s): **39.597 operações (≈ 660/s), 0 erros, p95 = 44 ms, p99 = 69 ms**, pior caso 189 ms.
- Antes da 014, o mesmo estresse fazia 14.123 operações com p95 = 136 ms e p99 = 436 ms; o Histórico levava ~345 ms. A **014** faz o banco avaliar as funções de permissão **uma vez por consulta** (e não uma vez por linha), sem mudar nenhuma regra de acesso (testado: usuário comum, gerente, desativado e visitante continuam com os mesmos bloqueios).
- **Telas** (Chromium, 10 sessões abertas ao mesmo tempo, navegando por todas as páginas, dados reais de chamados): troca de página em ~20–70 ms (mediana); Pareto, a mais pesada, ~145 ms; 0 erros de JavaScript; ~11 MB de memória por aba. O app tem ~750 KB (≈ 170 KB comprimido).

**O que NÃO foi medido** (e pode ser maior no seu ambiente): a latência de rede até o Supabase (tipicamente 30–150 ms por requisição, somada ao tempo do banco), o Realtime e o plano do Supabase (o gratuito divide CPU e pode “dormir” após inatividade — a primeira abertura do dia pode demorar alguns segundos), o Cloudflare Pages e a Edge Function. Os testes rodaram numa máquina com 2 núcleos, também ocupada pelo gerador de carga; o banco real tem mais folga.
**Conclusão:** para ~10 usuários o banco não é um gargalo (a folga é de centenas de vezes). Se algo parecer lento na prática, a causa provável é rede, “cold start” do plano gratuito ou o tamanho da lista carregada (o Backlog carrega até 1.000 linhas de uma vez).


## Enviar tarefas do Painel para Projetos
Botão **📦 Enviar para Projetos** no topo do Painel. Abre a lista das tarefas do dia (por bloco); marque as desejadas e confirme. Cada tarefa vira **um microprojeto** em *Projetos* com os padrões: **criticidade Média · status A iniciar (1 unidade) · data target = dia seguinte · responsável = você** (descrição da tarefa como demanda; observação “Criado a partir do Painel”). A criação é atômica (entra tudo ou nada). Tarefas que já existem em Projetos com o mesmo nome são sinalizadas (“já existe em Projetos”) para evitar duplicidade. A opção **“Remover as tarefas enviadas do Painel”** vem **desmarcada** (copia); marque para transferir de fato. Não exige migração. Se mudar o padrão, edite `src/components/EnviarProjetos.tsx`.


## Atas importantes (migrações 015 e 017) — substitui o registro de reuniões
- Menu **📝 Atas importantes**. Cada ata tem **nome da reunião, data, breve resumo (até 1.000 caracteres), texto colado (até 60.000 caracteres) e/ou o arquivo original** (Word .docx/.doc ou PDF, **até 10 MB**). É preciso ter pelo menos o texto **ou** o arquivo.
- **Tabelas e imagens:** só o arquivo anexado preserva a formatação original. Ao colar, entra apenas o texto. Por isso: anexe o arquivo quando a ata tiver tabelas/imagens e use o texto para ler rápido na tela e para a busca.
- **Clicar numa ata** abre a leitura completa (texto, botão **Baixar arquivo original**, **Copiar texto**, **Editar**, **Excluir**). A lista traz só nome, data, resumo e o selo 📎; o texto é buscado ao abrir.
- **Busca** por palavra: nome, resumo, **dentro do texto** e nome do arquivo; filtro por mês.
- **Só o dono vê as suas atas e os arquivos** (nem diretor/gerente/Analista Sr).
- **Onde o arquivo fica:** Supabase Storage, bucket privado `atas` (10 MB, só Word/PDF), em `<id do usuário>/<id da ata>/arquivo`; download por link temporário de 60 s. O texto fica na tabela `atas`.
- **Capacidade:** Free = 1 GB de arquivos (50 MB por arquivo), Pro = 100 GB. Uma ata em Word costuma ter 30–300 KB (1–3 MB com imagens): 10 pessoas × ~5 atas/semana ≈ 0,5 GB/ano sem imagens e ~2,6 GB/ano com imagens. Acompanhe em *Storage* no painel do Supabase.
- **Excluir** manda a ata e o arquivo para a **Lixeira por 48 h**; depois, o arquivo órfão é apagado do Storage quando o dono abrir a página. Se um **usuário for excluído de vez**, os arquivos dele não somem sozinhos: remova a pasta dele em *Storage → atas*.
- **Imprevistos** tem botão **⚡ Imprevistos** no topo do Painel. O registro de horário de reunião foi retirado, e o cartão “Tempo em reuniões” saiu do Painel; as reuniões antigas continuam no Histórico do dia.

## Aviso de capacidade (95%) e arquivamento das atas — migração 018

**Quem vê:** somente o Analista Sr (faixa vermelha no topo + cartão “📦 Espaço do plano” em Segurança). As funções do banco recusam qualquer outro perfil.

**Como funciona**
1. O sistema mede o **banco de dados** e os **arquivos (Storage)** contra os limites do plano (padrão Free: 500 MB e 1024 MB; em *Segurança → Ajustar limites* você troca por 8192 MB / 102400 MB no Pro e muda o percentual de aviso, padrão **95%**). Quando qualquer um dos dois atinge o percentual, a faixa aparece.
2. **Gerar backup e arquivar atas** monta **um único arquivo `backup-atas_AAAA-MM-DD_HHMM.zip`** e o baixa: `atas.csv` (abre no Excel), `atas.json`, `LEIAME.txt` e a pasta `arquivos/` com os Word/PDF originais por pessoa e por ata. Contém **todas as atas de todos os usuários**.
3. Só depois do backup o botão **Excluir todas as atas** é liberado: exige marcar “baixei e guardei” e digitar `EXCLUIR ATAS`. Ele apaga **exclusivamente a tabela de atas e seus arquivos no Storage** — nada de projetos, ideias, tarefas ou outros dados — e apenas as atas que entraram no backup e não foram editadas depois (atas novas criadas durante o processo ficam).
4. As atas excluídas **não vão para a Lixeira** (a cópia é o seu arquivo). Os usuários podem começar uma nova carga de atas na hora.

**Privacidade:** as atas são privadas de cada pessoa. Para o backup, o Analista Sr ganha leitura das atas de todos por uma “janela de manutenção” de **3 horas**, que **só abre com o limiar atingido** e é registrada na auditoria (abrir, backup, esvaziar). Fora dessa janela ele continua sem enxergar atas alheias.

**Limites e cuidados**
- O sistema não consegue confirmar que você realmente guardou o arquivo — abra o ZIP e confira antes de excluir.
- O ZIP é montado na memória do navegador: para volumes na casa de ~1 GB, use um computador (não celular). Limite técnico de ~3,5 GB por arquivo.
- Anexo que não puder ser baixado deixa a ata **fora** do backup e, portanto, **fora** da exclusão (aparece no LEIAME).
- O espaço de **arquivos** é liberado na hora; o do **banco** pode demorar a cair no painel do Supabase (o Postgres só devolve o espaço no próximo *vacuum*).
- O backup cobre só as atas. Se quiser incluir outras tabelas no futuro, é uma extensão simples.

## Importar a planilha de projetos (aba “Microprojetos”) e criticidade Recorrente — migração 019

A importação de Projetos lê o CSV da aba **Microprojetos** exatamente como a planilha está (Excel: deixe a aba ativa → *Salvar como → CSV UTF-8*; só a aba ativa é exportada). As colunas extras (Area, Pilar, Status, Último Status, Mês_Ref, “No Prazo”…) são ignoradas, exceto **Status** e **Mês_Ref**, usados nas regras abaixo.

- **Criticidade**: Alta, Média/Media, Baixa e **Recorrente** (nova, com cor própria nos filtros e gráficos). **“Alto” vira Alta** (e “Médio”/“Baixo” também são aceitos).
- **Data Target = “Recorrente”**: vira o **último dia do mês** da coluna **Mês_Ref** (o ano é o corrente; se o mês for posterior ao atual, ano anterior). As ocorrências recorrentes da mesma demanda + responsável + mês são **somadas em uma única linha** (quantidade e distribuição), para não perder unidades.
- **Distribuição zerada**: se Quantidade > 0 e A Iniciar/Em Andamento/Concluído/Cancelado estiverem todos 0, usa a coluna **Status** (Suspenso conta como Cancelado).
- **Linhas em branco** (sem demanda e sem responsável) são ignoradas em silêncio.
- **Linhas com erro não travam mais a importação**: as válidas entram e as com problema (responsável vazio, data inválida como “A definir” ou “12/11/206”, quantidade zero) aparecem na lista com o número da linha. Depois de corrigir, reenvie o arquivo: o que já entrou é pulado.
- O responsável precisa existir como **usuário ativo** (nome idêntico ou e-mail); acento e maiúscula não importam.
- Linhas **não recorrentes** idênticas (mesma demanda, responsável e data) continuam sendo puladas como repetidas.
- **Projetos**: o CSV da aba Macroprojetos (com a coluna **Responsável** adicionada) é reconhecido pela ausência de Criticidade e Quantidade: entra como **Projeto**, criticidade **média**, **1 unidade** no status da coluna Status (Concluído, Em andamento, A iniciar; Cancelado/Suspenso → cancelado). Data Target inválida (“A definir”) vira erro na lista.
- **Responsável** aceita e-mail, nome completo, **primeiro nome/sobrenome** (ex.: “Higor”) ou **iniciais** (ex.: “MA”), desde que resolva para uma única pessoa ativa.

## Novidades da migração 025 (feriados, metas, comentários, backup, avisos)
Aplique `supabase/025_feriados_metas_comentarios_backup_avisos.sql` (ou o `008_a_039_tudo_junto.sql`). É idempotente e **não apaga dados**.

- **🔔 Atenção** (Diretor, Gerente, Analista Sr; é a tela inicial deles): cartões clicáveis com melhorias de prazo vencido, SLA vencido, sem responsável, correções vencidas e atividades com data target vencida, mais suas **menções**.
- **Feriados no SLA:** *Configurações → Feriados*. Os nacionais já vêm até 2028; Analista Sr e Gerente incluem/removem. O SLA em dias úteis pula fim de semana **e** feriados (tela e banco usam a mesma regra).
- **Análise de chamados:** comparativo com **período livre** (mês × mês, quinzena × quinzena, mesmos dias…), **metas** (máx. de chamados/mês, proporcional ao período, e mín. % no prazo; Analista Sr e Gerente definem), **evolução mês a mês** das principais subcategorias/tipos/categorias e exportação **CSV / PDF (imprimir)** do comparativo.
- **💬 Comentários e @menções** em ideias, correções, projetos e atividades. Quem é mencionado vê o aviso em Atenção ou no To do diário por 14 dias. Apagar: o autor ou o Analista Sr.
- **💾 Backup** (*Segurança*): cópia interna automática toda segunda, 03:00 (guarda as 8 últimas), botão *Gerar agora* e *Baixar JSON* para guardar fora do Supabase. Jornadas pessoais e atas não entram (privadas).
- **↩ Desfazer última carga** (*Importar bases*): devolve a base de chamados anterior. Atividades do Backlog já criadas pela carga errada não são apagadas.
- **✉️ Aviso semanal por e-mail** (*Segurança*): resumo toda segunda, 08:00, para `jsilas@almavivadobrasil.com.br` (editável). Exige passos manuais: **AVISOS_POR_EMAIL.md**.
- **Versão no menu:** o rodapé do menu mostra o identificador do commit publicado (ajuda a confirmar que o deploy terminou).
- **Testes automáticos:** `npm test` (regras) e `tests/sql/025_testes.sql` (banco), rodados a cada envio ao GitHub (`.github/workflows/ci.yml`). Para mudar com segurança: **AMBIENTE_DE_TESTE.md**.

## Ordem do menu lateral
Atenção (só Diretor, Gerente e Analista Sr) · To do diário · Projetos · Histórico · Atas importantes · Lixeira · Configurações · Gestão da equipe · Jornadas da equipe · Melhorias · Correção/manutenção · Análise de chamados · Importar bases · e, sozinho no rodapé, **🛡️ Segurança**. Gestão/Jornadas da equipe e Importar bases/Segurança só aparecem para quem tem permissão. **Imprevistos** abre pelo botão **⚡ Imprevistos** no topo do Painel. A ordem está em `src/App.tsx` (`ITEMS`, `BACKLOG_ITEMS`, `IMPORT_ITEM`).

## Resumo do mês e regras da planilha (migração 027)

A Análise de chamados ganhou o bloco **Resumo do mês**, com os mesmos quatro gráficos da aba "Resumo Mês" da planilha (Concluídos, Concluídos no prazo, Pendentes no prazo e Casos reincidentes), para os últimos 3 ou 6 meses até o mês escolhido.

**Regras (iguais às da planilha):**
- *Casos* não incluem chamados **Improcedentes** (o painel mostra "+N improc." ao lado do total). **Cancelado** conta como concluído, como na planilha.
- *% no prazo* = concluídos no prazo ÷ **concluídos** (antes era ÷ todos os chamados, e prazo em branco contava como fora).
- *Prazo* vem da coluna **Status_Prazo** (a que a planilha calcula, inclusive para os pendentes). Sem ela, o painel usa "TRATADO DENTRO DO PRAZO?", que costuma estar vazia.
- *Reincidentes* vêm da coluna **REINCIDENTE ?** (SIM/NÃO); o % usa os concluídos como base.

**Para importar:** a base precisa ter as colunas `Status_Prazo` e `REINCIDENTE ?` (além das de sempre). Sem elas a importação avisa o que ficará incompleto.

**Migração:** aplique `supabase/027_chamados_reincidente.sql` (ou o `008_a_039_tudo_junto.sql`). Cria a coluna `reincidente` e atualiza a função de importação; não apaga dados.

## Instalar no celular (PWA)
O painel é um aplicativo instalável, sem loja e sem custo: abra o endereço do site no celular e instale.
- **Android (Chrome):** menu ⋮ → *Instalar aplicativo* (ou *Adicionar à tela inicial*).
- **iPhone (Safari):** botão Compartilhar → *Adicionar à Tela de Início*.
Arquivos: `public/manifest.webmanifest`, `public/sw.js` (service worker mínimo: só arquivos do próprio site; dados do Supabase nunca ficam em cache), `public/offline.html` e os ícones `icon-*.png`/`apple-touch-icon.png` (gerados do `favicon.svg`). Sem internet o app mostra a tela “Sem conexão”. Novas versões chegam sozinhas na próxima abertura.

## Status Rocco — antiga Semanal Italo (migração 028; renomeada na 029)
Menu **Status Rocco** (só Analista Sr; cada um vê apenas as suas semanais). Lista as reuniões por data, com **Nova semanal** e **Duplicar a última** (copia os textos, sem marcações e sem imagens).
Dentro da semanal: os 5 blocos (Básico, Implantações, Melhorias e customizações, Atualização das atividades, Próximos passos), um de cada vez em tela grande (setas ← → do teclado). Em cada bloco: textos editáveis, **imagens** (botão ou Ctrl+V; reduzidas a 1400 px) com legenda, reordenar/remover, a **flag “já discutido”** em cada texto e a **flag “bloco visto”**. “Modo reunião” esconde os controles de edição; “Tela cheia” para projetar. Salva sozinho. Tabela `semanais` (RLS só do dono); rode `028_semanal.sql` (ou o `008_a_039_tudo_junto.sql`).


### Filtro por responsável (Almawave / Almaviva)
Na Análise de chamados, o grupo **Responsável** do filtro restringe todo o painel (indicadores, resumo do mês, comparativo, subcategorias, Pareto, gráficos, lista e Responsáveis) à empresa escolhida. Aparece quando a base tem mais de uma empresa.


### Pedidos no Status Rocco
Cada etapa da agenda tem o quadro **Pedidos desta etapa** (adicionar, editar, remover, marcar como atendido). A aba final **Consolidado de pedidos** reúne todos, agrupados por etapa, com contagem de abertos/atendidos e botão **Copiar lista**. Ao duplicar a última semanal, os pedidos ainda em aberto vêm junto. Fica no mesmo campo `blocos` (sem migração nova).


### Identidade visual (revisão de design)
Paleta neutra (fundo cinza-frio, texto `ink`, bordas `linha`) com um único índigo de marca (`turq`) em ações e seleção; os tons `violet` do Tailwind foram redefinidos em `tailwind.config.js` para um índigo acinzentado. Menu lateral claro, agrupado, sem ícones; cartões e botões com cantos de 6–8 px e sem sombra; sem emojis decorativos; sem texto em caixa alta; login liso. Etapas do funil de melhorias usam uma única rampa de cor (verde só em Produção).

**Roteiro da reunião:** a primeira aba, **Reunião anterior**, traz os pedidos que ficaram em aberto da última (herdados ao duplicar): marque o que foi atendido e deixe aberto o resto. Depois siga pelos blocos da pauta, registrando os **Novos pedidos** de cada etapa. A aba final **Consolidado** separa: seguem em aberto (anteriores), novos pedidos e atendidos desde a reunião anterior, com **Copiar lista**.


## Atividades fixas no To do diário (migração 030)
Em **Gestão da equipe → Atividades fixas** (só Analista Sr) você define atividades para uma pessoa (ou para todos os analistas e guardiões): descrição, bloco do dia, dias da semana e vigência (início e fim opcional). No To do diário da pessoa a atividade aparece no topo do bloco, com a etiqueta **fixa**, e ela **só consegue marcar como feita**: não edita, não exclui e não adia para o dia seguinte (o banco também bloqueia). A tarefa é criada uma vez por dia, quando a pessoa abre o To do; "Limpar lista do dia → excluir tudo" não apaga as fixas. A tela mostra, por atividade, se foi feita hoje e quantas foram feitas nos últimos 14 dias (só conta os dias em que a pessoa abriu o To do). Pausar suspende a criação nos próximos dias; excluir remove a regra e libera as tarefas já criadas.


## Gerente e Diretor: mesmos poderes do Analista Sr (migrações 038 e 039)
A partir da migração 038 o **Gerente tem 100% das funções do Analista Sr**: todas as telas e módulos, convidar/alterar/excluir usuários, **Senha temporária**, Atividades fixas, Status Rocco (criar, editar e marcar pedidos), Importar bases, Segurança, Configurações, Lixeira, SLA, Validação de metas e Acesso da equipe. No banco, `is_manager()` passou a valer para `analista_sr` **e** `gerente`; as funções do servidor `invite-user`, `definir-senha` e `aviso-semanal` também aceitam os dois perfis. A migração 039 estende o mesmo a **Diretor** (`is_manager()` e `is_sla_admin()` valem para os três perfis, e as três funções do servidor também). Rode `038_gerente_como_admin.sql` e `039_diretor_como_admin.sql` (ou o `008_a_039_tudo_junto.sql`).

**Atividades fixas — editar (migração 042):** em *Gestão da equipe → Atividades fixas*, cada linha tem o botão **Editar** (texto, bloco, dias da semana e vigência). A função `fixa_editar` aplica a mudança também no To do de hoje em diante da pessoa (texto novo; muda de bloco; sai o que já não vale hoje e não foi feito); dias passados não mudam. Rode `042_fixas_editar.sql`.

**Menu do Diretor (visão gerencial):** à vista ficam só *Projetos e atividades*, *Melhorias*, *Correção/manutenção* e *Análise de chamados* (abre em Projetos e atividades). Todo o resto (Atenção, To do diário, Histórico, Atas, Lixeira, Configurações, Gestão da equipe, Acesso da equipe, Status Rocco, Validação de metas, Importar bases e Segurança) fica na pasta recolhível **Demais itens**, no fim do menu. É só organização do menu: as permissões continuam administrativas totais. Código em `src/App.tsx`.


## Módulo Ideias removido
A tela **Ideias** saiu do menu e do código. Os dados antigos continuam guardados no banco (tabela `ideas`, sem exclusão) e entram nos backups; o arquivo da tela está no histórico do Git caso precise voltar. As "ideias" de **Melhorias** (primeira etapa do funil) são outra coisa e continuam.


## Validação de metas (migrações 032, 033 e 034)
Menu **Validação de metas** (Diretor, Gerente e Analista Sr veem; só o Analista Sr altera). Quadro no layout combinado: por produto/cliente, **Indicadores habilitados**, e **Antes** e **Depois** da validação, cada um com *indicadores com metas* e *% com meta* (calculado: com meta ÷ habilitados, ex.: 16 de 48 = 33,3%).
- **Cadastro com logotipo:** *Novo produto* (nome + imagem PNG/JPG/SVG, reduzida automaticamente). No menu **⋯** de cada linha: *Editar produto* (nome/logotipo), *Subir*/*Descer* (ordem) e *Excluir* (com confirmação).
- **Sites:** no cadastro/edição do produto, marque um ou mais sites (MCZ, THE, FOR, NSS; opcional). Os sites aparecem como etiquetas no canto do logotipo. Migrações `033_metas_site.sql` e `034_metas_varios_sites.sql` (a 034 troca a coluna `site` por `sites`, mantendo o que já estava preenchido).
- **Logotipo centralizado:** ao enviar PNG/JPG, as margens transparentes ou brancas são recortadas automaticamente e a imagem é centralizada e ajustada dentro do cartão (sem distorcer). Logotipos já cadastrados com muita margem melhoram ao reenviar em *Editar produto*.
- **Filtro por site:** acima do quadro, os botões *Todos / MCZ / THE / FOR / NSS* (e *Sem site*, quando há produtos com e sem site) mostram só os produtos daquele site, com a contagem de cada um. Subir/Descer troca de lugar com o vizinho que está à vista.
- **Cor do cartão do logotipo:** o fundo do cartão segue a cor predominante do fundo do logotipo (Keeta amarelo, Banco PAN preto etc.). A cor é detectada no navegador a partir da imagem, sem coluna nova no banco. A detecção olha primeiro a borda do desenho (se ela tem uma cor sólida, é o fundo, mesmo com muito texto por cima, como a Keeta) e, se não, a cor que mais aparece; só vale quando há um bloco sólido ocupando boa parte da imagem; logotipo de letras/ícone sobre fundo transparente ou branco (ex.: Santander, Neoenergia) mantém o cartão branco para o desenho não sumir.
- **Apresentar em tela cheia:** o botão *Apresentar em tela cheia* (no topo, disponível também para o gerente e o diretor) abre o quadro em tela cheia, como no Status Rocco: o menu some, os botões de edição e de importação ficam escondidos e o quadro é ampliado para ocupar a tela. As setas ← → passam de um site para o outro (Todos, MCZ, THE, FOR, NSS, Sem site) e *Esc* ou *Sair da apresentação* volta ao normal. Clicar na evolução de um produto continua abrindo o histórico.
- **Atualizar manualmente:** *Editar números* abre os campos de todos os produtos; *Salvar alterações* grava só o que mudou.
- **Atualizar por base:** CSV com `Produto;Habilitados;Antes;Depois` (*Antes* é opcional; o botão *Baixar modelo CSV* traz o formato). Produto que já existe é atualizado pelo nome; o que não existe é criado (sem logotipo). Linhas com erro são ignoradas e listadas; a importação é tudo-ou-nada no banco.
- **Acompanhar o desenvolvimento:** cada mudança de números grava um instantâneo em `metas_historico` (data, origem: cadastro/edição manual/importação). A coluna **Evolução**, à direita de cada produto, mostra um mini gráfico, a variação em pontos percentuais e *de X% para Y%*; clicar nela abre o gráfico completo (antes tracejado, depois cheio) e a tabela do histórico.
- O banco impede indicadores com meta maiores que os habilitados.

## Fila de ideias (migração 036)
Na coluna **Ideia** de Melhorias cada cartão mostra sua posição (**#1** = próxima a ser priorizada). O Analista Sr clica em **⇅ Organizar fila de ideias** e abre uma janela só com as ideias: **arrasta** pela alça ⠿, **digita o número** da posição (Enter) ou usa **Topo / Fim**; o botão **Excluir** de cada linha manda a ideia para a Lixeira (48 h), na hora, sem esperar o Salvar; há busca para achar uma ideia. Nada é gravado até **Salvar fila** (e há **Desfazer mudanças**). A fila fica em `backlog_melhorias.fila_ideia` (separada de `ordem_top`, das "10 primeiras"). Ideia nova entra no fim; ao avançar para Priorização sai da fila e a função `melhorias_fila_ideias` (restrita ao Analista Sr) renumera tudo de uma vez.

## Senha temporária (função `definir-senha`)
O link de redefinição por e-mail é gasto por programas de segurança do e-mail corporativo (Safe Links) antes do clique. Alternativa sem e-mail: em **Gestão da equipe → lista de usuários**, o Analista Sr clica em **Senha temporária** na linha do usuário, confirma, e a plataforma mostra uma senha de 12 caracteres (só aparece uma vez; há botão Copiar). No primeiro acesso o usuário é obrigado a criar a própria senha (`user_metadata.trocar_senha`). A função roda no Supabase (`supabase functions deploy definir-senha`), só aceita Analista Sr ativo e não permite gerar a própria senha.

## Apresentação com muitos produtos
No modo apresentação (tela cheia) de Validação de metas, se a lista não couber na altura do monitor, ela é dividida automaticamente em **duas listas lado a lado** (a segunda continua de onde a primeira parou) e o quadro é ajustado ao tamanho da tela. Com poucos produtos continua uma lista só. Fora da apresentação a tela rola normalmente.

## Acesso da equipe (migração 037)
Menu **Acesso da equipe** (Analista Sr e Gerente): matriz de pessoas × dias mostrando quem abriu a plataforma — hora do primeiro acesso, ✗ em dia útil sem acesso, "·" para hoje ainda sem acesso e "–" para fim de semana/feriado. Períodos de 7, 14, 30 dias ou mês atual; cartões com acessaram hoje, aderência (dias úteis com acesso ÷ dias úteis) e quem está há 2+ dias úteis sem acessar; ordenação por menor aderência; exporta CSV. Por padrão mostra Analistas e Guardiões (há opção para incluir a gestão).
O acesso é gravado pela função `registrar_acesso()` (única forma de escrever na tabela `acessos`): ao entrar e a cada 10 min de uso com a aba visível. Antes da publicação o dia é estimado pelas ações do `audit_log` (marcado com ~), então quem só consultou sem alterar nada não aparece nesses dias.

## Status Rocco: pedidos passam de uma reunião para a próxima
Toda reunião nova (**+ Nova semanal**) já nasce com, em cada etapa, os pedidos da reunião anterior que **ainda não foram atendidos**, marcados como herdados; a reunião abre na tela "Pedidos da reunião anterior". Pedidos atendidos não são levados, e os textos e imagens começam em branco. **Duplicar a última** continua copiando também os textos. A reunião anterior fica como histórico, sem alteração.

## Qualidade das imagens do Status Rocco
Imagens coladas ou anexadas agora são mantidas até **2400 px** no maior lado (antes 1400 px em JPEG 80%, o que embaçava prints de telas grandes). A plataforma grava em **PNG** (texto e tabelas nítidos) ou **JPEG 92%**, o que ficar menor, e só reduz mais se a imagem passar de ~1,4 MB. Cada reunião aceita ~11 MB de imagens; passando disso, aparece um aviso em vez de falhar ao salvar. Imagens já coladas antes não ganham qualidade: é preciso colar de novo.

## C-SAT Rocco (migrações 040 e 041)
- Menu **C-SAT Rocco** (Diretor, Gerente e Analista Sr): é a planilha **Rocco_CSAT_Dashboard.xlsx** dentro do painel — as mesmas abas (Painel, Análise detalhada, Evolução, Comentários, Base de dados, Hierarquia, Regras, Dicionário), o mesmo layout (células, cartões, gráficos, cores e menu lateral) e **as mesmas fórmulas**: o motor em `src/csat/motor` executa as fórmulas originais do arquivo (conferido célula a célula com os valores salvos pelo Excel: 66 mil fórmulas, nenhuma diferença).
- Os filtros do Painel e da aba Comentários são listas suspensas como no Excel e valem só para quem está olhando. Edições em **Regras**, **Hierarquia** (nomes das colunas do QUADRO) e a revisão manual da **Base de dados** (Categoria_Manual, Obs_Revisao) são gravadas para todos (Analista Sr, Gerente e Diretor).
- Atualização em **Importar bases → 4 · C-SAT Rocco** (aceita .xlsx direto):
  - **Exportação de C-SAT do Rocco**: o mesmo que colar a exportação no fim da Base de Dados; Código já existente é pulado.
  - **QUADRO** (abas Colaboradores e STAFF): substitui os dois quadros.
  - **Planilha completa** (primeira carga): traz a base, os quadros e o que foi editado em Regras/Hierarquia; substitui tudo.
- Layout/fórmulas ficam em `src/csat/modelo.json`, gerado da planilha por `ferramentas/csat/gerar_modelo.py` (veja o LEIAME de lá).
- Banco: rode **`supabase/041_csat_rocco_planilha.sql`** uma vez (tabelas `csat_base`, `csat_quadros`, `csat_ajustes`). As tabelas `csat_respostas`/`csat_quadro` da versão anterior (040) não são mais usadas.

## Cockpit de acompanhamento (migração 043)
Menu **Cockpit** (Diretor, Gerente e Analista Sr; para o Diretor fica em "Demais itens"). Rode `supabase/043_cockpit.sql` (já aplicada no banco do projeto). Período no topo (7 dias, 30 dias, este mês, mês anterior ou datas livres). Quatro abas:
- **Visão geral** — por analista: **perda de prazo** (atividades com data-alvo vencida e ainda não concluídas ÷ atividades com data-alvo até hoje no período), **uso da ferramenta** (dias úteis com acesso ÷ dias úteis), jornada registrada (dias com To do), tarefas e fixas concluídas, **C-SAT da carteira**, chamados da carteira fora do prazo, atividades e melhorias em atraso, horário médio do 1º acesso e do 1º check. Verde/âmbar/vermelho conforme a faixa.
- **C-SAT por carteira** — C-SAT (notas 4 e 5 ÷ respostas) dos clientes de cada analista no período, cliente a cliente; lista também clientes com resposta mas sem responsável.
- **Linha do tempo** — escolha analista e dia: faixas de *ferramenta aberta*, *blocos*, *checks* e *ações* (criou/atualizou/excluiu) mais a sequência do dia, e a tabela dos últimos dias úteis (acesso e 1º→último check).
- **Carteiras** — define de qual analista é cada cliente (lista vem do C-SAT e dos chamados; o nome precisa bater com as bases). Cada cliente tem um único analista.
- Os horários de uso detalhados (sessões) só são guardados **a partir desta atualização** (tabela `acesso_pings`, 1 registro a cada ~10 min com a aba aberta, mantidos por 120 dias). Antes disso há só o primeiro/último acesso do dia, os checks, os blocos e as ações.

## Log de atividade e comportamento de uso (migrações 044 e 045)
Rode `supabase/044_log_atividade.sql` e `045_cockpit_uso.sql` (já aplicadas no banco do projeto). Gatilhos gravam em `log_atividade` cada ação do analista: check/desmarcar, criar/editar/excluir tarefa, iniciar/finalizar bloco, criar/editar/mudar status de atividade, comentário (sem o texto) e início de sessão. Guarda 180 dias; gestores veem todos e cada analista vê o próprio log. Importações e rotinas do servidor não entram.
Cockpit › **Comportamento de uso**: ranking com selo, mapa de calor (dias × horas) por analista e a explicação das regras.
- 🔴 **Marcação em lote**: ≥ 50% dos checks a partir das 17h, ou ≥ 50% em rajadas (5+ checks em 3 min), ou ≤ 2 horas ativas por dia. 🟢 **Uso contínuo**: ≤ 15% na última hora, ≤ 15% em rajadas e ≥ 5 horas ativas por dia. 🟡 **Uso concentrado**: o intermediário. ⚪ **Poucos dados**: menos de 10 checks ou 3 dias com ação.
- Faixas: manhã < 12h, tarde 12h–16h, fim do dia ≥ 16h. Os limites estão no topo de `src/pages/CockpitUso.tsx` e os horários nos parâmetros de `cockpit_uso`.
- Serve para puxar conversa, não como veredito. O histórico detalhado começa em 30/11/2026; antes só existem os horários dos checks.

## Correção/manutenção: filtro por responsável e cadastro de chamados (migração 046)
Rode `supabase/046_chamados_cadastro.sql` (já aplicada no banco do projeto).
- **Filtro de responsável:** na tabela de atividades há o filtro **Responsável** (com o botão **Meus**) e, na seção nova **Chamados**, o filtro **Analista Rocco** (botão **Meus chamados**, chips com os chamados em aberto de cada analista, status "Em aberto" por padrão, cliente e busca). Os nomes são comparados sem diferenciar acento ("Laís" = "Lais").
- **+ Novo chamado:** formulário com os mesmos campos do formulário de abertura (data identificação, responsável pela criação, Analista Rocco, tipo, categoria, subcategoria, tema e descrição da sinalização, clientes afetados, site, módulo impactado, visão-impacto, impacto de uso, tratativa, data início, ticket, SLA gerado, status, responsável pela correção*, data fim, dias tratativa, tratado dentro do prazo, observação, reincidente, chamado anterior, expurgo com justificativa e anexos). As listas vêm dos valores já usados na base e aceitam digitar um valor novo; subcategoria acompanha a categoria; **dias de tratativa** é calculado (data fim − data início; em branco enquanto o chamado está aberto) e "dentro do prazo" é sugerido pelas datas.
- **Mesma base da Análise de chamados:** o chamado vai para `backlog_chamados` (campo `origem = 'app'`, número `P0001`, `P0002`…) e gera a atividade correspondente em Correção/manutenção. Mapeamento: módulo impactado → `sistema_ofensor`; responsável pela correção → `responsavel`; Analista Rocco → `responsavel_rocco`; tratado dentro do prazo → `prazo`.
- **Importação da planilha** passa a apagar só os chamados importados: os criados na plataforma ficam (o "desfazer carga" também os preserva). Só os criados aqui podem ser editados (quem criou, o Analista Rocco do chamado, Analista Sr, Gerente e Diretor); os da planilha são só consulta.
- **Expurgo:** chamado marcado como expurgado (com justificativa) sai da Análise de chamados, da lista e das atividades.
- **Anexos:** imagens (PNG/JPG), PDF, Word e Excel, até 10 MB cada, no bucket privado `anexos-chamados`; liberados depois de salvar o chamado.

### Cockpit · Visão geral (reformulação visual)
Painel executivo: 4 cartões (uso, perda de prazo, tarefas, C-SAT), tabela "Desempenho individual" ordenável com detalhe por analista e "Pontos de atenção" gerados dos dados reais.
Sem mudança de banco nem de cálculo. Os critérios verde/âmbar/vermelho ficam em `src/lib/cockpitUi.ts` (`LIMITES`) e aparecem na tela; indicador sem dados aparece como "Sem dados"/"Sem respostas", nunca como zero. `Gauge.tsx` foi removido.

### Cockpit · uma pessoa só (para dar feedback)
Campo **Pessoa** no topo do Cockpit. Com alguém escolhido, todas as abas mostram só os dados dela: a tabela da equipe dá lugar ao detalhe aberto, "Pontos de atenção" e C-SAT ficam só com o que é dela, e somem as abas da equipe (Ranking, Carteiras, Jornadas) e a lista de nomes. A escolha vale enquanto a aba do navegador estiver aberta; **Ver toda a equipe** desfaz. O recorte fica em `src/lib/cockpitPessoa.ts`. Sem mudança de banco: é um filtro de tela, as permissões continuam as mesmas.

### C-SAT Rocco · reescrita nativa (em andamento)
Etapa 1: `src/csat/nativo/base.ts` calcula em código as ~50 colunas calculadas da base (hierarquia, empresa, categoria por palavra-chave, duplicados, semanas/meses, sentimento), sem o motor de planilha. A tela atual **não mudou**. Em C-SAT Rocco, o botão **✓ Conferir cálculo novo** (Analista Sr, Gerente, Diretor) compara, com os dados reais, o cálculo novo com o da planilha, coluna a coluna. Próximas etapas: Painel, Análise detalhada, Evolução e Comentários nativos, só depois de a conferência dar zero diferenças.
- Etapa 2 (Bloco A): aba **Painel (novo)** em C-SAT Rocco — filtros, cartões de Performance e Executiva (total, C-SAT, nota média, % negativas, respondentes únicos, variação semanal e significância) e destaques de comentários, calculados em `src/csat/nativo/painel.ts`. **✓ Conferir cálculo novo** agora também compara esses valores com o Painel atual, usando os mesmos filtros.
- Etapa 2 (Bloco B): o Painel (novo) agora tem, por perfil, **Distribuição das notas**, **Satisfação por motivo avaliado** e **Evolução da satisfação** (últimas 12 semanas), em `src/csat/ui/GraficosNovos.tsx`. A conferência compara também os dados desses gráficos com os do Painel atual.
- Etapa 2 (Bloco C): o Painel (novo) ganhou o **Pareto dos problemas relatados** (com a base e "incluir sem detalhe" escolhidos na própria tela) e a **Visão comparativa mês × mês** (evolução mensal, motivos, pontos de melhoria, C-SAT e % de negativas por site, temas e comentários que pedem ação). A conferência cobre todos esses valores.

## To do unificado: To do + Atividades em uma lista só (migração 066)
- **O que muda:** o To do deixa de ter blocos e a tela *Atividades* vira a **Visão geral** dentro dele. A entrega é o próprio registro de Atividades (`microdeliveries`, tipo `micro`) e a linha do dia (`daily_tasks.micro_id`) aponta para ela, então ninguém digita duas vezes. Tarefa avulsa conta como entrega; repetida e fixa são rotina.
- **Quem vê:** com a lista única ligada, cada pessoa vê só as próprias atividades (gestores veem todas; a líder vê as dos guardiões). Projetos seguem abertos a todos.
- **Chave:** *Configurações → To do e Atividades em uma lista só*: desligada, só para quem está testando ou para todo o time. A migração nasce **desligada**: aplicar o SQL e publicar o código não muda nada para ninguém.
- **Voltar:** o botão *Voltar para a versão anterior* traz de volta o To do com blocos e a tela Atividades, sem apagar registro. Para retirar também gatilhos e regras do banco, rode `supabase/066_reverter.sql`.
- **Ordem de publicação:** 1) rodar `066_todo_unificado.sql`; 2) publicar o código; 3) ligar para teste; 4) ligar para o time.
- **Testes:** `tests/lista-unica.test.ts` e `tests/sql/066_testes.sql` (este precisa de um Postgres de teste com as migrações até a 066).

## Cockpit · Ranking por mês com o Rocco (migração 067)
- **O que muda:** o ranking fecha por mês (o primeiro é novembro/2026) e compara nota e posição com o mês anterior. Tem pódio, quatro níveis com poses do Rocco, a nota aberta em quatro pilares e o próximo passo de cada pessoa. Só a gestão vê; guardiões não entram.
- **Nota:** 0 a 100, média ponderada de Cliente (C-SAT), Entregas, Chamados e Jornada. Cada pilar vale 0 no piso (metade da meta) e 100 na meta. A meta é **fixa** (antes era a média da equipe). Pilar sem amostra mínima sai da conta; abaixo da cobertura mínima (75% dos pesos) a pessoa fica sem nota.
- **Entregas:** só tarefa avulsa. Projetos, recorrentes e o que foi marcado como rotina ficam fora (`ranking_entregas`).
- **Regra única:** pesos, metas e amostras ficam em `ranking_config` e valem para todos os gestores (*Regras da nota → Salvar para todos*). Sem nada salvo, vale a regra sugerida de `src/ranking/regra.ts`.
- **Ordem de publicação:** 1) `supabase/067_ranking.sql`; 2) o código. A migração só acrescenta: para voltar, basta reverter o commit.
- **Testes:** `tests/ranking.test.ts` e `tests/sql/067_testes.sql`. A fonte Jost (`public/ranking`) é livre (licença OFL no mesmo diretório).

## C-SAT da carteira = painel C-SAT Rocco (migração 068)
- `cockpit_csat` passa a contar só respostas de **operadores** (módulo Performance), como o painel C-SAT Rocco ao abrir. Vale para Cockpit (Visão geral, Ranking, C-SAT por carteira) e 1:1. Respostas de gestores (Executiva) seguem visíveis no painel, no perfil Executiva.

## Cockpit · Meu ranking (migração 069)
- O analista tem a aba *Meu ranking* no próprio Cockpit: posição, nota, os quatro pilares, a comparação com o mês anterior e o próximo passo. Nenhum nome, nota ou resultado de colega aparece nem chega ao navegador; só a quantidade de pessoas com nota.
- **Banco:** `meu_ranking(mês, pessoa)` devolve só a linha de quem pergunta (a gestão pode pedir a de um analista, para o "Ver como"). `ranking_posicoes` calcula todos e é interna: ninguém da API executa. **A conta existe em dois lugares** (`ranking_posicoes` e `src/ranking/regra.ts`): ao mudar uma, mude a outra.
- **Testes:** `tests/sql/069_testes.sql`.
