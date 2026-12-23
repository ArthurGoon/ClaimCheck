# ClaimCheck: verificação de fatos com IA

[![CI](https://github.com/ArthurGoon/ClaimCheck/actions/workflows/ci.yml/badge.svg)](https://github.com/ArthurGoon/ClaimCheck/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ArthurGoon/ClaimCheck)](https://github.com/ArthurGoon/ClaimCheck/releases/latest)
[![Licença MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Extensão de Chrome que confere as afirmações da página que você está lendo. Um LLM lê o texto, busca evidências na web e mostra as fontes.

**Resultado principal.** Em 160 afirmações verdadeiras ou falsas do FEVER, uma base pública de checagem de fatos, acertou 85%. Quando deu um veredito, acertou 94% das vezes ([avaliação](#avaliação)).

**Como usar.** Abra o painel lateral e clique em **Verificar**, na página inteira ou só no trecho selecionado. Cada afirmação recebe um veredito (**confirmada**, **refutada** ou **inconclusiva**), a confiança, uma explicação de uma linha e as fontes. "Mostrar na página" destaca o trecho no texto.

![ClaimCheck no painel lateral do Chrome, ao lado de um artigo da Wikipedia](docs/claimcheck.png)

<sub>Página, busca e respostas reais (Wikipedia e Claude Haiku 5.5). Só as imagens de configuração e de erro usam respostas simuladas.</sub>

<details>
<summary>English summary</summary>

Chrome extension that fact-checks the page you are reading. It extracts the factual claims with an LLM, searches the web for evidence and returns a verdict for each one (confirmed, refuted or inconclusive), with confidence, a one-line explanation and sources. On 160 true or false claims from FEVER, a public fact-checking dataset, it got 85% right; when it gave a verdict, it was right 94% of the time. It was also run on 16 pages from different sites. Works with OpenRouter, Anthropic, OpenAI and Gemini using your own API key. JavaScript, Manifest V3, structured output, 90 tests and CI.

</details>

## Avaliação

O script de avaliação usa a mesma busca e o mesmo veredito da extensão. Modelo: Claude Haiku 5.5. Busca: só Wikipedia. Data: 23/12/2026.

### FEVER: 240 afirmações escritas por outras pessoas

Sorteio de 80 afirmações de cada classe do [FEVER](https://fever.ai/dataset/fever.html), com semente fixa.

| Afirmações verdadeiras ou falsas (160) | v1.2.0 | v1.3.0 |
|---|---:|---:|
| Veredito certo | 57,5% | **85,0%** |
| Inconclusiva | 41,3% | 9,4% |
| Veredito errado | 1,3% | 5,6% |
| Acerto quando dá veredito | 97,9% | 93,8% |

O intervalo de 95% do acerto da v1.3.0 vai de 79% a 90%.

**O que mudou entre as versões.** A v1.2.0 lia só a introdução de até dois artigos e desistia demais. A v1.3.0 procura também o segundo nome próprio da frase, lê o artigo inteiro e separa os trechos ligados à afirmação. Em troca, erra um pouco mais quando arrisca. O problema apareceu nos erros da v1.2.0 neste sorteio, e a nova busca foi ajustada em outras 100 afirmações antes de voltar a ele.

**Afirmações sem evidência (80).** O gabarito dessa classe diz que a Wikipedia de 2017 não resolvia a questão. A versão atual marcou 34 como inconclusivas e deu veredito em 46. Parte dessa diferença é do gabarito: "Bullitt é um filme de ação dirigido por Peter Yates" está marcada como sem evidência, e o artigo de hoje confirma a frase. Contando as três classes, o acerto é de 70,8% (macro-F1 de 0,69), contra 59,6% (0,60) da v1.2.0.

As respostas das duas versões, uma a uma, estão em [eval/fever_resultado.csv](eval/fever_resultado.csv).

### 24 afirmações em português e inglês

Conjunto que montei e que acompanhou o desenvolvimento, dividido igualmente entre as três classes: 24 certas em 24. Na versão anterior foram 22.

### 16 páginas de sites diferentes

Passei a extração, a busca e o veredito por páginas da Wikipedia, de jornais (Agência Brasil, BBC, g1, Pesquisa Fapesp), de sites escolares e de instituições como Embrapa, Fiocruz, NASA, Nobel e UNICEF. A extensão leu as 16, extraiu 78 afirmações e localizou 77 dos trechos na página.

| Confirmadas | Refutadas | Inconclusivas |
|---:|---:|---:|
| 45 | 3 | 30 |

Toda confirmação ou recusa cita uma fonte. As inconclusivas aparecem mais em notícia recente e em dado muito específico, que a Wikipedia não traz. Uma das recusas apontou uma diferença real: a página da NASA diz que o ano de Marte tem 669,6 sóis, e as fontes dão 668,6. Essas páginas não têm gabarito, então o teste mostra como a extensão se comporta em sites reais, e não uma taxa de acerto. Resultado completo em [eval/paginas_resultado.json](eval/paginas_resultado.json).

### Rodar a avaliação

```bash
OPENROUTER_API_KEY=... node eval/run.mjs                                  # as 24 afirmações
ANTHROPIC_API_KEY=... node eval/run.mjs --provider anthropic --dataset eval/fever.json
ANTHROPIC_API_KEY=... node eval/paginas.mjs --provider anthropic          # as 16 páginas
node eval/run.mjs --help
```

Os números acima saíram de um cliente local do modelo, não da API direta.

## Instalação

Não tem build. Precisa do Chrome 116 ou mais novo. Versão **1.3.0** ([notas](CHANGELOG.md)).

1. Baixe e extraia o ZIP da extensão na [release v1.3.0](https://github.com/ArthurGoon/ClaimCheck/releases/tag/v1.3.0) ou clone o repositório:

   ```bash
   git clone https://github.com/ArthurGoon/ClaimCheck.git
   ```
2. Abra `chrome://extensions`, ative o **Modo do desenvolvedor** e clique em **Carregar sem compactação**.
3. Escolha a pasta extraída ou clonada que contém o `manifest.json`.
4. Clique no ícone do ClaimCheck. O painel lateral abre direto na configuração.

Para atualizar, substitua os arquivos e clique em **Recarregar** em `chrome://extensions`.

## Configuração

O ClaimCheck usa um modelo de linguagem com a sua própria chave de API. O mais simples é a **OpenRouter**: uma chave só dá acesso a modelos de vários provedores, com cobrança por uso.

1. Crie uma chave em [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) e coloque créditos na conta.
2. No painel, escolha OpenRouter, cole a chave e clique em **Testar conexão**.
3. Salve.

| Provedor | Modelo padrão | Outros na lista |
|----------|---------------|-----------------|
| OpenRouter (recomendado) | `openai/gpt-6-luna` | Claude Haiku 5.5, Gemini 3.8 Flash, DeepSeek V4.1 Flash, Qwen 3.8 Flash |
| Anthropic | `claude-haiku-5-5` | Claude Sonnet 5.5 |
| OpenAI | `gpt-6-luna` | GPT-6 Luna Pro |
| Gemini | `gemini-3.8-flash` | Gemini 3.5 Flash Lite |

O campo de modelo aceita qualquer id digitado. As chaves ficam em `chrome.storage.local`, só neste navegador, e vão direto para o provedor escolhido.

**Busca de fontes.** A Wikipedia é sempre consultada, pela API oficial, no idioma da página e em inglês. Para cobrir notícias e sites fora da Wikipedia, dá para adicionar uma chave da [Tavily](https://app.tavily.com/) ou do [Brave Search](https://api-dashboard.search.brave.com/) nas configurações. Se uma busca falhar, o resultado sai com as fontes que responderam e um aviso discreto.

## Como funciona

```
página ─► texto principal (sem menu, rodapé, caixa de informações)
            │
            ▼
         extração (LLM, JSON com schema)
            │  até 5 afirmações (3, 5 ou 8 nas configurações), cada uma com o trecho literal da página e uma consulta de busca
            ▼
         busca de evidências, 3 afirmações em paralelo
            │  Wikipedia (idioma da página + inglês) e, se configurado, Tavily ou Brave
            │  na Wikipedia, lê o artigo inteiro; na web, as 2 melhores páginas
            │  remove duplicatas e a própria página e guarda só os trechos ligados à afirmação
            ▼
         veredito (LLM, JSON com schema)
            │  supported | refuted | not_enough_evidence, confiança, explicação, ids [E1, E3]
            ▼
         pós-processamento: ids inexistentes descartados,
         confirmar ou refutar sem citar fonte vira inconclusiva
```

O painel mostra primeiro a lista de afirmações e depois cada veredito, assim que fica pronto. Cancelar ou fechar o painel aborta as requisições em andamento.

O destaque na página usa a [CSS Custom Highlight API](https://developer.mozilla.org/docs/Web/API/CSS_Custom_Highlight_API), sem alterar o HTML do site.

## Decisões de projeto

- **Citação obrigatória.** As evidências recebem ids (`E1`, `E2`...) e o modelo devolve ids, não links, então não tem como inventar fonte. Confirmar ou refutar sem citar um id válido vira "inconclusiva".
- **A página não prova a si mesma.** O endereço da página checada sai das evidências.
- **Sem evidência, sem LLM.** Se a busca não acha nada relevante, o veredito é "inconclusiva" direto.
- **Uma chamada por afirmação.** Um erro afeta só aquela afirmação, e os resultados aparecem aos poucos.
- **Busca só por API oficial.** Buscadores bloqueiam leitura automática, então a Wikipedia é o padrão e Tavily e Brave são opcionais.
- **Mesmo código na extensão e na avaliação.** A pasta `lib/` não usa a API do Chrome, então os testes exercitam o mesmo caminho do navegador.

## Testes

```bash
npm test           # 90 testes, sem rede
npm run check      # sintaxe
npm run test:e2e   # 25 verificações no Chrome, com a extensão de verdade e busca real
```

Os testes cobrem os adaptadores de cada provedor, a validação do JSON, novas tentativas e cancelamento, a busca, a escolha de trechos e o veredito. O teste de ponta a ponta abre um artigo real, confere resultado, filtros, destaque, cancelamento e mensagens de erro, e usa um modelo simulado para rodar sem chave. O CI roda os dois primeiros a cada push. Detalhes em [docs/VALIDACAO.md](docs/VALIDACAO.md).

## Limitações

- Só com a Wikipedia, fatos recentes ou pouco cobertos tendem a sair como inconclusivos.
- A leitura vai até 12.000 caracteres e a verificação cobre as afirmações extraídas, não cada frase. O painel avisa quando a leitura foi parcial; para checar outra parte, selecione o trecho.
- Alguns sites bloqueiam leitura automática ou montam o texto com JavaScript. Nesses casos, vale só o resumo da busca.
- A confiança é a que o modelo declara, sem calibração.
- O FEVER está em inglês e é feito de fatos da Wikipedia. O acerto em notícias e em outros temas pode ser diferente.
- Os formatos de requisição da OpenRouter, da OpenAI e do Gemini foram conferidos na documentação e com chaves inválidas, não com uma chave válida.

## Mais imagens

| Configuração | Progresso | Fontes de uma afirmação inconclusiva |
|---|---|---|
| ![Configuração inicial](docs/configuracao.png) | ![Verificação em andamento](docs/progresso.png) | ![Fontes abertas](docs/claimcheck-fontes.png) |

| Erro com ação sugerida | Modo escuro |
|---|---|
| ![Chave recusada](docs/erro.png) | ![Modo escuro](docs/modo-escuro.png) |

## Estrutura

```
background.js       service worker: configurações, extração, pipeline, destaque
content.js          injetado na aba: extrai o texto e destaca trechos
sidepanel.*         painel lateral (configuração, progresso, resultados)
lib/
  pipeline.js       extração -> evidências -> veredito
  llm.js            adaptadores OpenRouter, Anthropic, OpenAI e Gemini, validação e retry
  providers.js      provedores, modelos e formato das configurações
  prompts.js        prompts
  schemas.js        JSON Schemas das respostas
  search/           Wikipedia, Tavily, Brave e o agente que junta tudo
  evidence.js       tokenização, ranqueamento, seleção de trechos
  verify.js         normalização do veredito e checagem das citações
  extract.js        extração do texto principal da página
  mock-llm.js       modelo simulado, só para testes
eval/               afirmações rotuladas, páginas de teste, métricas e scripts de avaliação
scripts/            teste ponta a ponta com Chrome headless e checagem de sintaxe
test/               testes com node --test
```

## Contribuir e relatar problemas

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Nunca inclua chaves de API ou conteúdo privado em uma issue.

## Licença

Código sob [MIT](LICENSE). A fonte Inter usa a [SIL Open Font License](fonts/OFL.txt). As afirmações em `eval/fever*` vêm do [FEVER](https://fever.ai/dataset/fever.html), sob licença CC BY-SA 3.0.
