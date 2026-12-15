# Controle Vida — Painel Diário Unificado (PWA)

Aplicação web progressiva (**PWA**) 100% client-side (HTML5, CSS3 e JavaScript puro — **zero build step** e sem frameworks pesados) para gestão integrada de **Trabalho**, **Financeiro**, **Saúde**, **Metas** e **Notas** em um único painel responsivo, com tema claro/escuro sincronizado, funcionamento offline via Service Worker, backup unificado em JSON e sincronização opcional em nuvem via **Google Sheets** e **Google Drive (Apps Script)**.

> Repositório oficial: `https://github.com/Byleozovisk/App_controle`

---

## Sumário

1. [Visão Geral e Arquitetura](#1-visão-geral-e-arquitetura)
2. [Design System V22 & Responsividade](#2-design-system-v22--responsividade)
3. [Shell Principal (Navegação, Tema, Backup e PWA)](#3-shell-principal-navegação-tema-backup-e-pwa)
4. [Módulo 1 — Trabalho (`#trabalho`)](#4-módulo-1--trabalho-trabalho)
5. [Módulo 2 — Financeiro (`#financeiro`)](#5-módulo-2--financeiro-financeiro)
6. [Módulo 3 — Saúde (`#saude`)](#6-módulo-3--saúde-saude)
7. [Módulo 4 — Metas (`#metas`)](#7-módulo-4--metas-metas)
8. [Módulo 5 — Notas (`#notas`)](#8-módulo-5--notas-notas)
9. [Sincronização em Nuvem (Google Sheets & Google Drive)](#9-sincronização-em-nuvem-google-sheets--google-drive)
10. [Persistência Local (`localStorage`) e Backup Unificado](#10-persistência-local-localstorage-e-backup-unificado)
11. [Atalhos de Teclado](#11-atalhos-de-teclado)
12. [Estrutura de Diretórios](#12-estrutura-de-diretórios)
13. [Como Executar Localmente e Publicar](#13-como-executar-localmente-e-publicar)

---

## 1. Visão Geral e Arquitetura

O **Controle Vida** adota uma arquitetura de **Shell + Módulos Isolados em `<iframe>`**, combinando isolamento de estado/CSS com comunicação leve e compartilhamento de tema e armazenamento na mesma origem:

- **Carregamento sob demanda (Lazy Loading):** o módulo **Trabalho** é carregado de forma imediata (`eager: true`), enquanto **Financeiro**, **Saúde**, **Metas** e **Notas** têm seus `<iframe>` criados apenas no primeiro acesso e permanecem montados em memória ao alternar entre abas (sem perda de rolagem ou estado).
- **Separação lógica de Metas e Notas:** ambos residem em `modules/metas-notas/`, mas são carregados em dois módulos independentes no Shell via query string (`?view=metas` e `?view=notas`), mantendo seus dados e layouts totalmente especializados.
- **Zero dependências de build:** basta servir a raiz do repositório em qualquer servidor estático (ou GitHub Pages). A única biblioteca externa opcional é o **Chart.js 4.4.1** (via CDN), com fallback nativo em `<canvas>` para o velocímetro de eficiência quando offline.
- **PWA e Offline-First:** registrado por `manifest.json` e `sw.js` (cache `controle-vida-v33`), utilizando estratégia **network-first** para assets da mesma origem com fallback automático para cache quando offline, além de recarregamento automático único via `controllerchange` ao publicar atualizações.

---

## 2. Design System V22 & Responsividade

Todo o Shell e todos os módulos compartilham a linguagem visual **V22 (Organic Clean Bento)** definida em `shared/tokens.css`, `app.css` e `shared/v22-module.css`:

- **Paleta e Tipografia:**
  - Fonte principal: **Plus Jakarta Sans** (fallback `Inter` / `system-ui`).
  - Modo Claro: fundo `#F3F5F4`, superfícies `#FFFFFF`, destaques floresta profunda `#122B22` e verde primário `#2A5C43`.
  - Modo Escuro: fundo `#0B1713`, superfícies `#12231C`, bordas `#234035` e acentos menta `#6EE7B7` / `#A3E6C5`.
  - Cores semânticas preservadas para faixas de meta no módulo **Trabalho**: **Mínima** (`#e8a317` âmbar), **Alvo** (`#2e9e5b` verde), **Superação** (`#0a5ad6` azul), **Abaixo** (`#d64545` vermelho) e **Modo Férias** (`#7C5CFA` roxo).
- **Layout Responsivo (Desktop, Tablet e Mobile):**
  - **Desktop (`> 820px`):** barra lateral retrátil (`248px` expandida / `76px` recolhida, estado persistido em `localStorage`) + área de trabalho principal.
  - **Mobile (`<= 820px`):** barra superior compacta (título do módulo ativo, tema e backup) + barra de navegação inferior fixa com os **5 módulos** (`Trabalho`, `Finanças`, `Saúde`, `Metas`, `Notas`), respeitando `env(safe-area-inset-*)`.
  - **Barra interna fixa (sticky):** a barra `.top` de sub-abas permanece fixa no topo ao rolar em todos os módulos (`overflow-x: clip` em `html, body` para bloquear rolagem horizontal sem quebrar `position: sticky`).
  - **Indicador de sincronização adaptativo:** em telas maiores exibe pílula com status e horário (`Sincronizado • HH:mm`); em telas mobile (`<= 640px`) colapsa para um **ponto luminoso circular** padronizado em todos os módulos.

---

## 3. Shell Principal (Navegação, Tema, Backup e PWA)

Arquivos: `index.html`, `app.css`, `app.js`, `shared/theme.js`, `shared/backup.js`, `manifest.json`, `sw.js`.

- **Splash screen suave:** tela de abertura orgânica não bloqueante (`pointer-events: none`) na entrada do app.
- **Roteamento por hash e memória da última aba:** suporta `#trabalho`, `#financeiro`, `#saude`, `#metas` e `#notas` (além de redirecionar o legado `#metas-notas` para `#metas`) e restaura automaticamente a última aba aberta via `controle-vida-tab`.
- **Sidebar retrátil:** botão de recolher/expandir na barra lateral com persistência em `controle-vida-sidebar-collapsed`.
- **Sistema de Temas sincronizado (`shared/theme.js`):**
  - Alternância em 3 modos: **Auto** (`🌓`, segue o SO), **Claro** (`☀️`) e **Escuro** (`🌙`).
  - Propagação instantânea do Shell para todos os `<iframe>` carregados via `postMessage({ type: "cv-theme" })` e sincronização entre abas via evento `storage`.
- **Modal de Backup Unificado (`shared/backup.js`):**
  - **Exportação:** gera download de `controle-vida-backup-AAAA-MM-DD.json` contendo todas as chaves salvas no `localStorage` do app.
  - **Importação:** valida o JSON, restaura todas as chaves no `localStorage` e recarrega automaticamente todos os `<iframe>` montados.
- **Service Worker (`sw.js`):** pré-cacheia os 24 arquivos essenciais da aplicação, limpa versões antigas no evento `activate` e faz fallback para o cache offline quando não há rede.

---

## 4. Módulo 1 — Trabalho (`#trabalho`)

Arquivos: `modules/trabalho/index.html`, `modules/trabalho/style.css`, `modules/trabalho/script.js`.

Painel completo para acompanhamento comercial de **Eficiência de Leads**, **Prêmio & Remuneração Variável (Aditivo Porto)**, **Simulação Isolada** e **Agendamentos de Retorno**.

### 4.1. Sub-aba `Eficiência`
- **Seletor de Mês de Referência:** dropdown personalizado com navegação por teclado (`↑`, `↓`, `Enter`, `Esc`), cobrindo do histórico salvo (ou últimos 12 meses) até o próximo mês, marcando o mês `(atual)`.
- **Modo Férias (30 dias):** switch `🏖️ Férias` no banner hero por competência mensal. Quando ativo, congela as metas de eficiência e prêmio/RV daquele mês, exibe banner informativo roxo e registra o mês como `Férias` no histórico mensal.
- **Metas de Eficiência personalizáveis por mês:**
  - Padrão: **Mínima `82%`**, **Alvo `84%`**, **Superação `87%`**.
  - Modal **⚙ Editar** permite definir percentuais específicos para o mês filtrado (validando `1% < Mínima < Alvo < Superação < 99,9%`).
- **Velocímetro (Gauge) de Eficiência:**
  - Gráfico semicircular Chart.js com 4 arcos semânticos (`Abaixo`, `Mínima`, `Alvo`, `Superação`), marcações dinâmicas nas metas do mês e ponteiro customizado — com fallback nativo em Canvas 2D caso esteja offline sem Chart.js.
- **Carteira de Leads (Fases 1 a 6 + Perdidos):**
  - Contadores com botões `−` / `+` e digitação direta, exibindo participação percentual de cada etapa, **Total de Leads** e **Eficiência** em tempo real.
  - **Fórmula da Eficiência:** `(Fase 6 ÷ Total de Leads) × 100`, onde `Total = soma(Fase 1..6 + Perdidos)`.
  - Botão **Limpar este mês** para zerar rapidamente a competência selecionada.
- **Estatísticas & Previsão de Metas:**
  - Calcula o saldo de **Leads trabalháveis (Fases 1 a 4)** e o **Teto de eficiência** usando apenas a carteira atual (considerando Fase 5 como venda nas previsões de fechamento).
  - Para cada meta (**Mínima**, **Alvo**, **Superação**), calcula automaticamente 3 cenários:
    - **A) Fechando leads atuais:** quantos dos leads em Fases 1–4 precisam ser fechados e a taxa de conversão exigida.
    - **B) Vendas novas de fora:** quantas vendas adicionais fora da carteira atual seriam necessárias.
    - **C) Cenário combinado:** caso os leads das Fases 1–4 não bastem, calcula quantas vendas extras ainda faltam após fechar 100% deles.
- **Histórico Mensal:** tabela consolidada de todos os meses com registros ou marcados como férias (Mês, Total de Leads, Vendas, Eficiência e tag de Status).

### 4.2. Sub-aba `Prêmio` (Aditivo Porto)
- **Hero de Prêmio e RV:** exibe o **Prêmio realizado**, barra de progresso sobre a meta mensal e a **RV total estimada do mês** detalhada nos 3 pilares (`Renovação`, `SAC` e `Monitoria`).
- **Acompanhamento de Metas (Mensal, Semanal e Diária Dinâmica):**
  - Meta mensal editável por mês via modal **⚙ Editar** (padrão `R$ 450.000,00`).
  - Calendário automático de **dias úteis** do mês (exclui sábados, domingos e feriados nacionais fixos: `01/01`, `21/04`, `01/05`, `07/09`, `12/10`, `02/11`, `15/11`, `20/11`, `25/12`).
  - Recálculo dinâmico da **Meta semanal atualizada** e da **Meta diária atualizada** dividindo o saldo faltante pelos dias úteis restantes, com indicação visual se a meta diária subiu, caiu ou permaneceu igual à inicial.
- **Lançamento Diário:** tabela com todos os dias úteis do mês (destacando a linha de hoje) e máscara monetária em Real (`R$`).
- **Apuração de Remuneração Variável (17 Faixas — Cláusula 6ª):**
  - Enquadramento automático nas **17 faixas de prêmio** (da 1ª Faixa `R$ 0` a `R$ 101.838` até a 17ª Faixa `R$ 417.963` a `R$ 439.038+`, com alíquota total máxima de até `0,840%`).
  - **Pilar 1 — Renovação Bruta (Peso 30% a 70%):** sincronizado automaticamente com o percentual da sub-aba `Eficiência`, aplicando a alíquota da faixa correspondente (`Mínima`, `Alvo` ou `Superação`).
  - **Pilar 2 — SAC (Peso 15%):** switch **Zero SAC no mês**.
  - **Pilar 3 — Monitoria (Peso 15%):** campo numérico com validação automática de critério (`> 85%`).
  - **Tabela de Faixas expansível:** `<details>` com todas as 17 faixas, destacando a faixa atualmente enquadrada.

### 4.3. Sub-aba `Simulação`
- **Ambiente 100% isolado:** permite testar qualquer cenário de prêmio emitido, faixa de eficiência (`Mínima`, `Alvo`, `Superação`), `Zero SAC` e `Nota de Monitoria` sem alterar dados reais nem disparar sincronização.
- Ações rápidas: **📥 Puxar mês selecionado** (carrega os números reais atuais no simulador) e **Zerar simulação**.

### 4.4. Sub-aba `Retornos` (Agendamentos & Alertas)
- **Gestão de retornos:** criação via modal com **Nome do cliente**, **Fase do funil (`Fase 1` a `Fase 6`)** e **Data/horário**.
- **Badge de contagem:** mostra na aba `Retornos` o total de agendamentos pendentes e destaca os atrasados em vermelho (`⏰ Atrasado`).
- **Ações nos cards:** `Concluir`, `Reagendar` e `Excluir` (com confirmação em 2 cliques por segurança: `Excluir` → `Confirmar?` por 3s).
- **Motor de Alertas em tempo real (verificação a cada 1 segundo + `visibilitychange`):**
  - Dispara modal de alerta (`Hora do retorno!`), vibração no dispositivo (`navigator.vibrate`) e notificação nativa do navegador (`Notification API`, mediante permissão).
  - Opções no alerta: **Adiar em 10 min**, **Retorno concluído** ou **Reagendar** para nova data/hora.
- **Histórico de Retornos Concluídos:** lista recolhível com data agendada, data de conclusão e botão **Limpar concluídos**.

---

## 5. Módulo 2 — Financeiro (`#financeiro`)

Arquivos: `modules/financeiro/index.html`, `modules/financeiro/style.css`, `modules/financeiro/script.js`.

Sistema de **previsão de fluxo de caixa dia a dia** com transporte automático de saldo entre meses, simulador de impacto em tempo real e reservas em caixinhas.

### 5.1. Motor de Projeção & 4 Pilares Financeiros
- **4 pilares:** `+ Entrada`, `- Saída`, `Economia` (aportes vinculados ou avulsos) e `Diário` (gastos variáveis diários).
- **3 frequências de lançamento:**
  - `Único` (apenas na data escolhida);
  - `Mensal Fixo` (repete todo mês ajustando automaticamente para o último dia em meses mais curtos);
  - `Parcelado (Nx meses)` (de 2 a 60 parcelas, exibindo badge `atual/total`).
- **Orçamento Diário Previsto:** projeção automática de gasto diário variável configurável (`a partir de hoje`, `mês inteiro` ou `desligado`), com opção de pular/restaurar dias específicos (`skippedDailyDates`).
- **Transporte automático de saldo:** projeta continuamente o saldo diário e mensal ao longo de um horizonte de **12 meses**, carregando o saldo final de um mês como saldo inicial do mês seguinte.

### 5.2. Sub-aba `Previsão Dia a Dia`
- **Navegação temporal:** setas `‹` / `›`, botão `Hoje` e popover seletor de **Mês/Ano** ao clicar no rótulo do mês.
- **KPIs do mês:** visão consolidada de entradas, saídas, economias/diários e saldo projetado.
- **Filtros por chip:** `Todos`, `Entradas`, `Saídas`, `Economias` e `Diários`.
- **Tabela diária interativa:** lista todos os dias do mês com dia da semana, lançamentos do dia, variação líquida e saldo previsto acumulado.
- **Inspetor do Dia:**
  - No desktop (`>= 980px`), painel lateral fixo com os detalhes do dia selecionado + mini-resumo das Caixinhas.
  - No mobile (`< 980px`), abre automaticamente em modal ao tocar em qualquer dia.
  - Permite editar/excluir regras, alternar o orçamento diário previsto naquele dia e lançar novo item direto na data.

### 5.3. Sub-aba `Resumo & Mês a Mês`
- **Gráfico de Projeção — Próximos 12 Meses:** gráfico em Chart.js mostrando a evolução do saldo final projetado mês a mês.
- **Tabela Comparativa Mês a Mês:** exibe `Mês`, `Saldo Inicial`, `Entradas`, `Saídas`, `Economias` e `Saldo Final`. Clicar em qualquer mês abre diretamente sua visão em `Previsão Dia a Dia`.

### 5.4. Sub-aba `Economias`
- **Caixinhas & Reservas:** criação de caixinhas com saldo atual e meta opcional, exibição de progresso e ações diretas de **Aportar** (desconta do saldo previsto no dia escolhido e soma na caixinha) e **Resgatar** (subtrai da caixinha e lança como crédito/entrada no dia escolhido), além de exclusão.
- **Gestão de Regras Recorrentes e Parceladas:** lista consolidada de todas as regras fixas/parceladas ativas com edição e remoção rápidas.

### 5.5. Modal `+ Lançar / Simular` com Simulador de Impacto Real
- Antes mesmo de confirmar um lançamento (ou edição), calcula e exibe em tempo real:
  - **Fim deste mês (`Atual → Novo`)**;
  - **Saldo projetado em 3 meses**;
  - Alerta visual indicando se o lançamento mantém o saldo saudável ou se gera saldo negativo no horizonte.

---

## 6. Módulo 3 — Saúde (`#saude`)

Arquivos: `modules/saude/index.html`, `modules/saude/style.css`, `modules/saude/script.js`.

Painel diário de **nutrição, hidratação, exercícios, evolução corporal e plano alimentar**, com dados iniciais de exemplo e opção de zerar para começar do zero.

### 6.1. Sub-aba `Diário`
- **Navegação por data:** botões `‹`, `›` e `Hoje` (com rótulos amigáveis `Hoje`, `Ontem`, `Amanhã` ou `DD/MM`).
- **Calorias & Macronutrientes:** barra de progresso de calorias (mostrando quanto resta ou excedeu da meta) e cartões individuais para **Proteína (g)**, **Carboidrato (g)** e **Gordura (g)**.
- **Hidratação Diária (Garrafa 1L):** meta diária em `ml` com contagem de garrafas (`ex.: 0/3 garrafas de 1L`), barra de progresso percentual e botões rápidos (`+250 ml`, `+500 ml`, `+1 Garrafa (1L)`, `-250 ml`).
- **Refeições do Dia:** 4 blocos (`Café`, `Almoço`, `Lanches`, `Jantar`) com total calórico por refeição e botão **Editar** (lápis + texto no desktop, ícone circular de lápis no mobile) abrindo o modal de edição proporcional de gramas/macros e remoção de itens.
- **Plano Alimentar (somente leitura):** módulo exibido logo abaixo das refeições no `Diário`, apresentando em texto limpo (sem botões) as refeições, suplementos e orientações configurados em **Ajustes**.
- **Modal `Registrar Alimento` (seleção em botões + IA Gemini):**
  - Seletor de refeição em **4 botões rápidos** (`☕ Café`, `🍽️ Almoço`, `🥪 Lanches`, `🌙 Jantar`).
  - **1. ✨ Texto (IA Gemini):** escreva naturalmente o que comeu e o **Gemini** identifica cada item, estima gramas, calorias e macros (Tabela TACO) com prévia revisável antes de registrar (inclui estimativa rápida offline se a chave ainda não estiver configurada).
  - **2. 📷 Foto (IA Gemini + Câmera):** tire foto na hora pela câmera (`getUserMedia` + fallback nativo `capture="environment"`) ou envie da galeria; a imagem é comprimida automaticamente em canvas e analisada pela visão multimodal do Gemini para identificar cada alimento do prato e estimar calorias/macros.
  - **3. ✏️ Manual:** registro direto de rótulos/porções manuais.

### 6.2. Sub-aba `Exercícios`
- **Atividade do Dia & 7 Dias:** calorias gastas no dia, minutos ativos e resumo dos últimos 7 dias (treinos, minutos e kcal).
- **Passos Diários:** meta diária (`8.000 passos`), barra de progresso e atalhos (`+1.000`, `+2.500`, `+5.000`, `Definir`).
- **Registro de Treinos (`+ Novo Treino`):** 6 modalidades (`Musculação`, `Corrida`, `Caminhada`, `Ciclismo`, `Natação`, `Cardio / Outro`), cálculo automático de calorias por MET + peso do perfil, distância opcional (`km`) e passos.
- **Sincronização Automática com Google Fit (`fitness/v1`):** uma vez conectado em **Ajustes → Google Fit**, a aba `Exercícios` sincroniza silenciosamente passos, treinos, distância e calorias do smartwatch (filtrando sessões de sono/inatividade e evitando duplicatas via `googleFitId`).

### 6.3. Sub-aba `Progresso`
- **Consistência Calórica (Últimos 7 dias):** gráfico de barras comparando o consumo diário com a meta, exibindo **Média diária** e **Dias na meta** (`<= 108%` da meta).
- **Evolução de Peso & IMC:** registro diário de pesagens (`30` a `300 kg`), cálculo automático de **IMC**, variação acumulada desde a primeira pesagem, **gráfico SVG de linha** das últimas 8 pesagens e histórico com exclusão por data.

### 6.4. Sub-aba `Ajustes`
- **Calculadora de Metas (Mifflin-St Jeor — TMB / TDEE):** calcula automaticamente calorias diárias conforme sexo, idade, peso, altura, nível de atividade (`1.2` a `1.725`) e objetivo (`Perder peso: -20%`, `Manter`, `Ganhar massa: +15%`), derivando metas de **Proteína** (`2,0 g/kg` para perda / `1,8 g/kg` para manutenção ou ganho), **Gordura** (`28%` das kcal), **Carboidrato** (restante calórico) e **Água** (`35 ml/kg` arredondado de 50 em 50 ml).
- **Metas Diárias Manuais:** ajuste livre de calorias, água, proteína, carboidratos e gorduras.
- **Notificações de Hidratação (Garrafa 1L / Recargas):** configura horário de início e fim, tamanho da garrafa (`500 ml`, `750 ml`, `1 L`, `1,5 L`), número de garrafas por dia (`ex.: 3× 1L = 3.000 ml`) e ritmo dos alertas (`Por garrafa 3×`, `Meia garrafa 500 ml`, `Copo 250 ml`), marcando os horários exatos de recarga (`🧴 G1`, `🧴 G2`, `🧴 G3`) e disparando notificação nativa, vibração e barra flutuante `✓ Bebi +X ml`.
- **Inteligência Artificial (Gemini):** cadastro seguro local da chave da API Gemini (`aistudio.google.com/apikey`), escolha de modelo (`gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3-flash-preview`) com fallback automático inteligente e teste de conexão em 1 clique.
- **Google Fit (OAuth 2.0):** cadastro do `Client ID` do Google Cloud (`Fitness API`), guia passo a passo com a origem atual, conexão via Google Identity Services e sincronização sob demanda/automática (a conexão fica concentrada em **Ajustes**, sem botões extras na aba principal de Exercícios).
- **Plano Alimentar (Nutricionista):** importação via texto colado ou arquivo `.txt` (organiza automaticamente Refeições, Suplementos e Orientações) exibido em modo somente leitura no `Diário`.
- **Dados & Backup individual de Saúde:** exportar `saude-backup-AAAA-MM-DD.json`, importar JSON, restaurar exemplo ou zerar registros.

---

## 7. Módulo 4 — Metas (`#metas`)

Arquivos: `modules/metas-notas/index.html?view=metas`, `modules/metas-notas/style.css`, `modules/metas-notas/script.js`.

Gerenciador objetivo de metas pessoais de curto, médio e longo prazo:

- **Criação rápida:** título (até 100 caracteres), **Categoria** (`Pessoal`, `Trabalho`, `Financeiro`, `Saúde`, `Estudos`) e **Prazo** opcional.
- **Acompanhamento de progresso:** barra visual percentual (`0%` a `100%`) e botões rápidos `-10%`, `+10%`, `Concluir` (`100%`), `Reabrir` (`50%`) e `Excluir`.
- **Filtros:** `Todas`, `Em andamento` (`< 100%`) e `Concluídas` (`100%`).
- **Resumo no banner hero:** contador dinâmico de metas ativas.

---

## 8. Módulo 5 — Notas (`#notas`)

Arquivos: `modules/metas-notas/index.html?view=notas`, `modules/metas-notas/style.css`, `modules/metas-notas/script.js`.

Cofre de conhecimento pessoal inspirado no **Obsidian**, integrado visualmente ao **Design V22**, com persistência **Local-First (`localStorage`) + sincronização automática com o Google Drive**.

### 8.1. Estrutura do Workspace (Estilo Obsidian)
- **Ribbon lateral (Desktop):** acesso rápido a **Busca Rápida (`Ctrl+K`)**, **Nova Nota**, **Nota Diária**, **Grafo Global** e alternância do **Painel Inspetor Direito**.
- **Explorador do Cofre (3 abas):**
  - **Arquivos:** árvore de pastas aninhadas em múltiplos níveis (recolhíveis, com cores automáticas por pasta raiz, contador de notas, criação/exclusão de pastas e botão de expandir/recolher tudo).
  - **Busca:** filtro em tempo real por título, pasta e conteúdo completo das notas.
  - **Tags:** nuvem interativa de `#tags` extraídas automaticamente do cofre com contagem de ocorrências.
- **Drag & Drop na árvore:** arraste arquivos para mover entre pastas ou reordenar, e arraste pastas para reorganizar sua ordem.
- **Abas Abertas + Histórico de Navegação:** múltiplas notas abertas em abas simultâneas, botão `+` alinhado à barra superior, breadcrumb clicável da pasta e botões `←` / `→` de histórico.
- **Experiência Mobile:** o Explorador (`☰`) e o Inspetor (`◫`) abrem como gavetas deslizáveis (*slide-over drawers*) com backdrop escurecido; a barra de formatação Markdown vira uma faixa horizontal deslizável com toque.

### 8.2. Editor WYSIWYG Live Preview & Markdown Instantâneo
- **Edição contínua sem bordas de linha (`contenteditable`):** converte sintaxe Markdown visualmente no instante em que você digita e serializa de volta para `.md` puro sem perdas:
  - Títulos: `# `, `## `, `### `
  - Formatação inline: `**negrito**`, `*itálico*`, `==destaque==`, `~~tachado~~`, `` `código` ``
  - Listas e tarefas: `- ` / `* ` (marcadores) e `- [ ] ` / `- [x] ` (checklists interativos clicáveis)
  - Citações e Callouts estilo Obsidian: `> ` e `> [!tip]`, `> [!info]`, `> [!warn]`, `> [!warning]`, `> [!note]`
  - Conexões bidirecionais: `[[Nome da Nota]]` com menu autocomplete ao digitar `[[` (clicar abre a nota ou cria automaticamente se ainda não existir)
  - Tags: `#tag`
  - Imagens incorporadas do Drive: `![[imagem.png]]`
- **Barra de comandos rápidos Markdown:** `H1`, `H2`, `B`, `I`, `==`, `☑`, `• Lista`, `❝`, `[!tip]`, `[[Link]]`.
- **Modos de visualização:** `Editar` (Live Preview), `Leitura` (renderização limpa) e `Grafo` (Grafo Global).
- **Propriedades da nota e Barra de Status:** seletor de pasta, pílulas de tags detectadas, horário da última atualização, fixar nota (`📌`), excluir nota (`🗑️`) e contadores de **backlinks**, **palavras** e **caracteres**.
- **Nota Diária (`📅`):** abre ou cria automaticamente a nota do dia (`AAAA-MM-DD`) na pasta `Diário`.
- **Quick Switcher (`Ctrl+K` / `Ctrl+O`):** modal de busca instantânea para saltar para qualquer nota ou criar uma nova diretamente pelo teclado.

### 8.3. Painel Inspetor Direito & Grafos Interativos
- **Grafo Local:** mini-mapa das conexões diretas (links de saída e backlinks) da nota ativa com botão `Expandir ↗`.
- **Sumário (Outline):** índice automático clicável dos cabeçalhos (`H1`–`H3`) da nota atual.
- **Backlinks e Links de Saída:** listagem em tempo real de todas as notas que citam ou são citadas pela nota atual.
- **Grafo Global Responsivo (`<canvas>`):**
  - Simulação física força-dirigida com pré-aquecimento e resfriamento (`alpha cooling`) para zero flickering.
  - Suporte a **pan** (arrastar fundo), **zoom** (scroll, pinça touch e botões `+` / `−` / `⌖ Ajustar`), arrastar nós individualmente, clicar no nó para abrir a nota e alternar conexão por `#tags`.
  - **Rótulos limpos sob demanda:** o nome do arquivo aparece em uma pílula flutuante apenas ao passar o mouse (hover) sobre o nó, mantendo o grafo limpo mesmo com dezenas/centenas de notas.
  - Redimensionamento automático via `ResizeObserver` e legenda por cor de pasta raiz.

---

## 9. Sincronização em Nuvem (Google Sheets & Google Drive)

O aplicativo é **100% funcional offline sem conta**, mas oferece sincronização bidirecional opcional usando **Google Apps Script** implantado na conta do próprio usuário (sem intermediários):

| Módulo | Backend em Nuvem | Como funciona | Status |
| :--- | :--- | :--- | :--- |
| **Trabalho** | Google Sheets (Apps Script `POST`) | Cria/sincroniza automaticamente 5 abas (`Premio_Mensal`, `Premio_Diario`, `Leads_Mensal`, `Metas_Eficiencia`, `Agendamentos`). Protegido por `API_TOKEN` (comparação tempo constante), sanitização anti-formula-injection e `LockService`. Envio automático com debounce após alterações. | Ativo |
| **Financeiro** | Google Sheets (Apps Script `GET`/`POST`) | Sincroniza `lancamentos`, `economias` (caixinhas) e `fechamentos` mensais. Suporta pull inicial, push automático (debounce `1,2s`), re-sync automático ao voltar para a aba (`visibilitychange` > 15s) e gerador embutido de token + código `Code.gs`. | Ativo |
| **Notas** | Google Drive (Apps Script `POST`) | **Arquitetura Local-First:** abre instantaneamente do `localStorage` e sincroniza arquivos `.md` e subpastas aninhadas com a pasta `Notas` no Google Drive (`pull` sem lock para leitura rápida; `saveNote`, `deleteNote`, `createFolder`, `deleteFolder` com `LockService` enviando itens para a lixeira do Drive). Sincronização automática ao abrir a aba (`350ms`) e ao retornar (`visibilitychange` > 60s). Ignora `.obsidian`, `.trash`, `gemini-scribe` e pastas iniciadas por `.`. | Ativo |
| **Saúde & Metas** | Local (`localStorage` + Backup JSON) | Persistência local imediata e incluídos no Backup Unificado JSON do Shell (sincronização direta com Sheets reservada para futura atualização). | Local / Backup JSON |

Em todos os módulos com sincronização ativa, o modal já inclui **gerador criptográfico de token (`window.crypto.getRandomValues`)**, botão **📋 Copiar código Apps Script** pronto para colar em `script.google.com`, validação obrigatória de URL `HTTPS` e status padronizado (`Conectar ...`, `Sincronizando...`, `Salvando...`, `Salvando na nuvem...`, `Sincronizado • HH:mm`, `Erro na sync`, `Erro ao salvar`).

---

## 10. Persistência Local (`localStorage`) e Backup Unificado

Chaves utilizadas na aplicação e contempladas pelo `shared/backup.js`:

| Chave `localStorage` | Módulo / Escopo | Conteúdo |
| :--- | :--- | :--- |
| `controle-vida-theme` | Shell (`theme.js`) | Tema escolhido (`auto`, `light`, `dark`) |
| `controle-vida-tab` | Shell (`app.js`) | Último módulo aberto |
| `controle-vida-sidebar-collapsed` | Shell (`app.js`) | Estado recolhido/expandido da barra lateral (`0`/`1`) |
| `controle-vida-home-widgets-v1` | Início (`modules/inicio`) | Ordem, visibilidade e largura (`1 col` / `2 col`) dos blocos na página inicial |
| `metas-eficiencia-v2` | Trabalho | Metas mensais personalizadas (`min`, `alvo`, `sup`) |
| `leads-eficiencia-v3` | Trabalho | Carteira mensal de leads (Fases 1–6 + Perdidos) |
| `premio-rv-v1` | Trabalho | Metas mensais de prêmio, lançamentos diários, Zero SAC, Monitoria e Modo Férias |
| `agendamentos-v1` | Trabalho | Lista de retornos pendentes e concluídos |
| `sheets-sync-cfg-v1` | Trabalho | URL `/exec`, token e timestamp da sync do Trabalho |
| `financeiro_previsao_v2` | Financeiro | Saldo base, orçamento diário, regras, caixinhas e fechamentos (migra legados `controle_vida_financeiro_v1` e `app_do_breno_v1`) |
| `fin_sheets_url`, `fin_sheets_token`, `fin_sheets_last_sync` | Financeiro | Configuração e horário da sync do Financeiro (migra legados `financeiro_sheets_url` e `financeiro_last_sync`) |
| `saude_controle_v1` | Saúde | Perfil TMB, metas, diário alimentar/água, exercícios/passos, histórico de peso e plano alimentar (migra legado `segue_a_nutri_v2`) |
| `saude_gemini_cfg_v1` | Saúde | Chave local da API Gemini e modelo selecionado |
| `saude_gfit_cfg_v1` | Saúde | OAuth 2.0 Client ID e estado/horário da sincronização com Google Fit REST API (`fitness/v1`) |
| `saude_sheets_url`, `saude_sheets_token`, `saude_sheets_last_sync` | Saúde | Configuração e horário da sincronização automática da aba Saúde com Google Sheets (`SAUDE_*`) |
| `metas-pessoais-v1` | Metas | Lista de metas pessoais com categoria, prazo e progresso |
| `notas-diarias-v1` | Notas | Cache local das notas Markdown do cofre |
| `notas-pastas-v1` | Notas | Árvore de pastas e subpastas do cofre |
| `notas-drive-images-v1` | Notas | Mapa de imagens `.png/.jpg/.webp/.gif` indexadas no Drive |
| `notas-drive-sync-cfg-v1` | Notas | URL `/exec`, token e timestamp da sync com Google Drive |

---

## 11. Atalhos de Teclado

### Globais (Shell Principal)
| Atalho | Ação |
| :--- | :--- |
| `Alt + 1` | Abrir módulo **Início** (Painel de Widgets) |
| `Alt + 2` | Abrir módulo **Trabalho** |
| `Alt + 3` | Abrir módulo **Financeiro** |
| `Alt + 4` | Abrir módulo **Saúde** |
| `Alt + 5` | Abrir módulo **Metas** |
| `Alt + 6` | Abrir módulo **Notas** |
| `Esc` | Fechar modal aberto (Backup ou modais internos dos módulos) |

### Módulo Notas
| Atalho | Ação |
| :--- | :--- |
| `Ctrl + K` ou `Ctrl + O` (`Cmd` no Mac) | Abrir / fechar **Busca Rápida (Quick Switcher)** |
| `Ctrl + E` (`Cmd + E` no Mac) | Alternar entre modo **Editar (Live Preview)** e **Leitura** |
| `[[` no editor | Abrir autocomplete de links internos entre notas |

---

## 12. Estrutura de Diretórios

```text
Controle_V11.8/
├── index.html                  # Shell principal (sidebar, barra mobile, stage de iframes, modal backup)
├── app.css                     # Estilos do Shell V22 + responsividade mobile
├── app.js                      # Roteamento de módulos, tema, sidebar, backup e registro do SW
├── manifest.json               # Manifesto PWA (ícones, tema #122B22, modo standalone)
├── sw.js                       # Service Worker (cache controle-vida-v45, network-first + fallback offline)
├── README.md                   # Esta documentação
├── shared/
│   ├── tokens.css              # Design tokens V22 (claro/escuro + cores semânticas)
│   ├── v22-module.css          # Camada visual Organic Clean Bento compartilhada por todos os módulos
│   ├── theme.js                # Gerenciador e sincronizador de tema entre Shell e iframes
│   ├── backup.js               # Exportação e importação JSON unificada do localStorage
│   ├── icon.svg                # Ícone vetorial do app
│   ├── icon-192.png            # Ícone PWA 192×192
│   └── icon-512.png            # Ícone PWA 512×512
└── modules/
    ├── inicio/                 # Página Inicial personalizável com 10 widgets Bento (drag & drop, 1/2 col)
    │   ├── index.html
    │   ├── style.css
    │   └── script.js
    ├── trabalho/               # Eficiência, Prêmio/RV (17 faixas), Simulação, Retornos + Sheets Sync
    │   ├── index.html
    │   ├── style.css
    │   └── script.js
    ├── financeiro/             # Previsão Dia a Dia, Resumo 12 meses, Caixinhas, Simulador + Sheets Sync
    │   ├── index.html
    │   ├── style.css
    │   └── script.js
    ├── saude/                  # Diário Calórico/Macros/IA Gemini, Água, Exercícios (Google Fit), Progresso/IMC e Ajustes
    │   ├── index.html
    │   ├── style.css
    │   └── script.js
    └── metas-notas/            # Metas Pessoais (?view=metas) e Cofre de Notas Obsidian + Drive Sync (?view=notas)
        ├── index.html
        ├── style.css
        └── script.js
```

---

## 13. Como Executar Localmente e Publicar

### Execução local
Como o app utiliza **Service Worker** e comunicação entre `<iframe>` na mesma origem, execute por meio de qualquer servidor HTTP local (em vez de abrir via `file://`):

```bash
# Opção 1 — Python 3
python -m http.server 4173

# Opção 2 — Node.js (npx)
npx serve -l 4173 .
```

Em seguida, acesse `http://127.0.0.1:4173/` no navegador.

### Publicação (GitHub Pages)
Por ser uma aplicação estática sem etapa de build, basta manter os arquivos na branch `main` e habilitar o **GitHub Pages** apontando para a raiz (`/`) da branch `main`:

```powershell
git push origin main
```

> Ao atualizar arquivos estáticos em produção, lembre-se de incrementar `CACHE_NAME` em `sw.js` para garantir que todos os dispositivos instalem o novo Service Worker e recarreguem automaticamente os assets atualizados.

---

## 14. App Nativo de PC (Windows `.exe`) e Android (`.apk`)

O repositório inclui scripts prontos para empacotar exatamente o mesmo app para **Windows** (Electron 45) e **Android** (Capacitor 7), sem alterar nada da versão Web:

### Gerar Executáveis Windows (`.exe`)
```powershell
npm install
npm run build:win
```
Saídas limpas organizadas em **`builds/Windows/`**:
- **`Controle-Vida-Setup-1.0.3.exe`**: instalador Windows (NSIS em Português) com atalho na Área de Trabalho e Menu Iniciar.
- **`Controle-Vida-Portavel-1.0.3.exe`**: executável portável (roda direto sem precisar instalar).

### Gerar APK Android (`.apk`)
```powershell
npm run build:apk
```
Saída limpa organizada em **`builds/Android/`**:
- **`Controle-Vida-1.0.3.apk`**: APK assinado compatível com Android 6.0+ até Android 15 (com permissões mínimas de Internet, Câmera, Vibração e Notificações).

> **Dica para compartilhar com namorada/amigos:** envie o arquivo `.exe` (Setup ou Portável) para PC ou o `.apk` para Android. Cada pessoa conecta sua própria planilha do Google Sheets / pasta do Drive / chave Gemini diretamente no aparelho — nenhum dado pessoal ou senha fica embutido no instalador.
