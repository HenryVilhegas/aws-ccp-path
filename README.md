# AWS Cloud Practitioner Path (CLF-C02)

App de estudo para a **AWS Certified Cloud Practitioner (CLF-C02)**, com foco em quem vem de **defesa cibernética**: o Domínio 2 (Segurança, 30% da prova) tem visão **🔴 atacante** e **🔵 defensor**, e os outros domínios trazem os ganchos de segurança de cada serviço.

## Como abrir
Dê dois cliques em `iniciar.bat` e acesse `http://localhost:8010` (requer Python).
Se você já tinha aberto a versão anterior, aperte **Ctrl+F5** uma vez para carregar o conteúdo novo.
Abrir o `index.html` direto (file://) não funciona: o navegador bloqueia o carregamento dos dados.

## Módulos
- **0 · Plano e Visão Geral**: formato da prova, por que CLF-C02 (e não AI Practitioner) para defesa, plano de 4 semanas, palavras-chave da prova e próximos passos (Security Specialty).
- **🧱 Base de TI e Nuvem (do zero)**: 14 lições para quem quer entender de verdade antes dos serviços: servidor, IP/portas/protocolos, DNS e HTTPS, firewall/NAT/rede privada, virtualização e contêineres, armazenamento bloco/arquivo/objeto, bancos de dados, datacenter e disponibilidade, por que a nuvem existe, IaaS/PaaS/SaaS e responsabilidade, identidade, criptografia, logs/backup/DR e uma arquitetura completa. Cada lição: **🎬 cenário real** com pergunta e resposta escondida, **🧠 analogia**, explicação, **☁️ como fica na AWS**, **🔴/🔵 visão de segurança** e link para o domínio da prova.
- **1 · Conceitos de Nuvem (24%)**: benefícios, IaaS/PaaS/SaaS, Well-Architected, CAF e 7 Rs, economia.
- **2 · Segurança e Compliance (30%)**: responsabilidade compartilhada, IAM, KMS/CloudHSM/Macie, SG x NACL, WAF/Shield, CloudTrail/GuardDuty/Inspector/Security Hub, Artifact/SCP/Control Tower.
- **3 · Tecnologia e Serviços (34%)**: infraestrutura global, computação, storage, bancos, rede, IA/analytics, integração.
- **4 · Cobrança, Preços e Suporte (12%)**: On-Demand/RI/Savings Plans/Spot, Cost Explorer/Budgets, planos de suporte (inclui a mudança de planos de 2026/2027).
- **🎯 Os 5 pilares (nível Associate)**: IAM, VPC, EC2, S3 e Serverless (Lambda e companhia) de cabo a rabo, no nível da Solutions Architect Associate. Lógica de avaliação de políticas IAM e políticas JSON comentadas; desenho de VPC em 3 camadas, SG x NACL, endpoints e conectividade; tipos de EBS, compras, IMDSv2 e Auto Scaling; classes do S3, Object Lock, replicação e bucket policies; limites da Lambda, SQS/SNS/EventBridge/Step Functions; e um capítulo de diagnóstico (timeout x AccessDenied). Com cenário, analogia, 🔴/🔵, 63 questões de cenário com "por que não", 44 flashcards, 14 desafios de AWS CLI e 6 cenários práticos (inclui ler Flow Logs e achar o erro numa política).
- **📌 Mapa de Serviços**: "preciso de X → serviço Y" em 7 categorias, cobrindo a lista oficial de serviços da prova (117 flashcards + questões de cenário).
- **🧪 Laboratórios**: 10 roteiros para fazer numa conta AWS sua (Free Tier/créditos): proteger a conta, alarme de custo, CloudTrail, GuardDuty + alerta por e-mail, S3 blindado, EC2 sem porta 22, simulação de chave vazada, Security Hub e limpeza final. Cada lab tem custo, passos, CLI, verificação, o que cai na prova e limpeza.

- **🤖 Tirar dúvidas**: faça perguntas em português. Sempre funciona a **busca no material** (offline e grátis): ela acha as seções, flashcards e questões do app que respondem, com os termos destacados e link para abrir a seção. Opcionalmente, com uma **chave da API da Anthropic** (⚙️ IA), o Claude responde usando esses trechos como base, cita as seções e fecha com "Na prova:". A chave fica salva só no seu navegador e as chamadas vão direto para api.anthropic.com. Use uma chave só para o app, com limite de gasto baixo no console da Anthropic, e não salve em computador compartilhado.

## Números
- **580 questões** (430 nos 4 domínios, usadas no Simulado Geral, + 80 no Mapa de Serviços + 70 na Base de TI), 151 difíceis no estilo "qual é a MELHOR opção" e 59 de múltipla resposta.
- **1.740 explicações de "por que não"**: toda alternativa errada de toda questão tem o motivo de estar errada.
- **309 flashcards**, 28 desafios de terminal, 28 cenários práticos, 10 laboratórios.

## Como o conteúdo foi revisado
- **Escopo**: conferido contra o exam guide oficial da CLF-C02 (task statements 1.1–4.3) e a lista oficial de serviços in-scope.
- **Base técnica**: as skills oficiais da AWS para agentes de IA ([Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws)): `aws-security`, `aws-iam`, `aws-billing-and-cost-management`, `aws-compute`, `aws-storage`, `aws-networking`, `aws-database`, `setting-up-cloudtrail-multi-region`. Delas vieram, por exemplo: a separação Security Hub / Security Hub CSPM, GuardDuty Attack Sequences, os descontos atuais de Savings Plans (Compute ~66%, EC2 Instance ~72%, Database SP), o Free Tier de créditos (desde jul/2025) e pegadinhas de EC2 (instance store, quotas x capacidade).

## O que este app tem a mais que os outros
- **Aprender por cenário**: toda seção dos 4 domínios abre com um 🎬 problema real ("a fatura subiu 40%", "credencial usada às 2h de outro país") para você pensar antes de ver o serviço que resolve.
- **Questões de múltipla resposta** ("Escolha 2"), como na prova real.
- **Simulado no formato da prova**: navegar entre questões, marcar 🚩 para revisão, grade de questões, trocar a resposta até finalizar, tempo no ritmo real (65 questões / 90 min).
- **Simulado Geral** no peso oficial (24/30/34/12%) com **nota estimada de 100 a 1000** (corte 700).
- **Caderno de erros com revisão espaçada**: toda questão errada (em qualquer modo) volta em 1, 3, 7, 14 e 30 dias. Acertou na última caixa, sai do caderno.
- **Pontos fracos**: acerto por tópico em todos os módulos, com botão "Treinar".
- **Prontidão para a prova**: média dos 3 últimos simulados gerais (de 40+ questões).
- **Desempenho por tópico/domínio** em cada resultado.
- **Busca no material** (sem diferenciar acentos), **tabelas** comparativas e **sequência de dias 🔥**.
- Terminal com **AWS CLI** (resposta a incidente: inativar chave, religar CloudTrail, snapshot para forense, Cost Explorer).
- Cenários práticos com **análise de eventos do CloudTrail** e de **fatura suspeita** (cryptojacking).
- **"Por que as outras não"** depois de cada resposta, e "por que a sua não serve" na revisão dos erros.
- **🚩 Reportar questão**: marca questões suspeitas com um comentário; a lista é exportada em .txt na tela 0 · Plano.
- **🎯 Meta diária** de questões (10/20/40/65) no topo, com histórico dos últimos 7 dias.
- **Backup do progresso** (Exportar/Importar na tela 0 · Plano): leva o progresso para outro PC ou celular.
- **Instalável e offline (PWA)**: no Chrome/Edge, abra pelo `iniciar.bat` e clique em "Instalar app" na barra de endereço.

## Usar no celular (GitHub Pages)
O app é estático, então dá para publicar de graça no GitHub Pages (o workflow já está em `.github/workflows/pages.yml`, igual ao do app de inglês):
1. Crie um repositório no GitHub e envie esta pasta (`skill_aws_ccp`) para a branch `main`.
2. No repositório: Settings → Pages → Source: **GitHub Actions**.
3. Depois do deploy, abra o link no celular e use "Adicionar à tela inicial". Funciona offline depois da primeira visita.
4. Para levar o progresso: Exportar no PC → mandar o arquivo para o celular → Importar.

## Dados (`app/data/`)
Por módulo: `<id>.json` (flashcards e questões), `<id>-study.json` (resumo), `<id>-deep.json` (a fundo), `<id>-terminal.json` e `<id>-pbq.json` (quando houver).
Opcionais, carregados se existirem: `<id>-extra.json` (mais questões/flashcards) e `<id>-pbq-extra.json` (mais cenários).

Formato de questão de múltipla resposta: `"answer": [1, 3]` (índices das corretas). Uma única correta: `"answer": 2`.
Blocos do material: `scene` (história, pergunta, resposta), `analogy`, `aws`, `h`, `p`, `list`, `table` (primeira linha = cabeçalho), `red`/`blue`, `tip`, `warn`, `code`, `svg`, `seealso`.

## Avisos
- Questões **originais**, escritas a partir do exam guide público da CLF-C02. Não são dumps.
- A nota de 100–1000 é uma **estimativa linear**; a AWS usa escala própria.
- Os comandos do terminal são para **a sua conta/laboratório**. Nunca teste em conta sem autorização.
- Confira sempre a página oficial da AWS para preço, datas e escopo atualizados.
