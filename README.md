# ClaimCheck: o que esta página afirma é verdade?

[![CI](https://github.com/ArthurGoon/ClaimCheck/actions/workflows/ci.yml/badge.svg)](https://github.com/ArthurGoon/ClaimCheck/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ArthurGoon/ClaimCheck)](https://github.com/ArthurGoon/ClaimCheck/releases/latest)
[![Licença MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[![A frase da página é marcada, um fio a liga ao trecho da Wikipedia e o carimbo mostra o veredito](docs/checagem.gif)](https://arthurgoon.github.io/ClaimCheck/)

### **[Abrir a página e checar uma frase](https://arthurgoon.github.io/ClaimCheck/)**

Não precisa instalar nada. Clique em uma frase e veja o trecho que confirma ou nega. São 16 páginas reais e as 160 frases do teste, com os erros também. As respostas são gravadas.

O ClaimCheck é uma extensão de Chrome que confere as afirmações da página que você está lendo. Ela separa os fatos do texto, procura cada um na Wikipedia e responde se as fontes confirmam, negam ou não bastam para decidir.

Conferir um texto na mão exige abrir várias abas e achar a frase certa em cada fonte. A extensão faz essa busca e entrega o trecho e o link, para a decisão final continuar com quem lê.

## Resultado

**Em 160 afirmações com resposta conhecida, a extensão acertou 128 (80%).** Em 25 ela preferiu dizer que não sabia, e em 7 deu a resposta contrária à da base. A margem de erro vai de 73% a 85%.

**Quando deu uma resposta, acertou 95% das vezes** (128 de 135 confirmações ou recusas). Sem um trecho que exista na fonte, a resposta vira "inconclusiva". Essa conta não inclui outras 80 frases, que a base deixa em aberto: em 38 delas a extensão deu resposta.

**O modelo sozinho, sem nenhuma fonte, acertou 138 (86%).** Nesta base a busca não aumentou o acerto: o que ela acrescenta é a prova, com o trecho e o link para conferir.

[![As 160 frases do teste, uma marca para cada: 128 certas, 25 sem decisão e 7 diferentes da base](docs/painel.png)](https://arthurgoon.github.io/ClaimCheck/#teste)

## Como funciona

1. **Leitura.** A extensão pega o texto principal da página, sem menu, rodapé nem partes escondidas.
2. **Afirmações.** Um modelo de linguagem (LLM, a mesma tecnologia dos assistentes de texto) escolhe até 5 fatos que dá para conferir e copia o trecho em que cada um aparece.
3. **Busca.** Para cada fato, a extensão procura artigos na Wikipedia, no idioma da página e em inglês, e separa as partes ligadas à afirmação. Dá para ligar também uma busca na web aberta.
4. **Resposta.** O modelo lê só esses trechos e responde **confirmada**, **refutada** ou **inconclusiva**. Ele precisa apontar a fonte e copiar a frase que decide.
5. **Conferência.** O código verifica se a fonte existe e se a frase copiada está mesmo nela. Se não estiver, a resposta vira inconclusiva.

![A extensão no painel lateral do Chrome, ao lado de um artigo da Wikipedia](docs/claimcheck.png)

A própria página nunca conta como fonte. Se a busca não achar nada, a resposta é inconclusiva, sem consultar o modelo.

## Como foi avaliado

As afirmações vêm do [FEVER](https://fever.ai/dataset/fever.html), uma base pública de frases em inglês escritas por outras pessoas a partir da Wikipedia, cada uma marcada como verdadeira, falsa ou sem evidência. Foram sorteadas 240 que não participaram do desenvolvimento nem usam os mesmos artigos, 80 de cada tipo. Modelo: Claude Haiku 5.5. Busca: só Wikipedia. Data: 23/12/2026.

| Mesmas 160 verdadeiras ou falsas | Certas | Não decidiu | Erradas |
|---|---:|---:|---:|
| **ClaimCheck 1.4.0** | **128 (80,0%)** | 25 | 7 |
| ClaimCheck 1.3.0 | 123 (76,9%) | 30 | 7 |
| Só o modelo, sem fontes | 138 (86,3%) | 14 | 8 |

As diferenças cabem na margem de erro, então esta conta não mostra uma versão mais precisa que a outra. O que a 1.4.0 traz é outra coisa: só dá uma resposta com um trecho que existe na fonte, avisa quando a busca falha e resistiu aos 6 testes com páginas que tentam dar ordens ao modelo.

**As 80 sem evidência.** São frases que a Wikipedia de 2017 não resolvia. A extensão deixou 42 em aberto e decidiu 38 com a Wikipedia de hoje. Contando os três tipos, o acerto é de 70,8% (170 de 240).

**16 páginas reais.** A extensão também passou por páginas da Wikipedia, de jornais, de sites escolares e de instituições como Embrapa, Fiocruz, NASA e UNICEF. Das 79 afirmações encontradas, 41 foram confirmadas, 4 refutadas e 34 ficaram inconclusivas. Essas páginas não têm resposta conhecida, então mostram como a extensão se comporta, e não uma taxa de acerto.

**Um segundo conjunto, de 24 afirmações** em português e inglês, acompanhou o desenvolvimento: acertou as 24. Como ajudou a construir a extensão, não serve como prova de acerto.

As respostas, uma a uma, estão na [demonstração](https://arthurgoon.github.io/ClaimCheck/) e em [eval/fever_novas_resultado.json](eval/fever_novas_resultado.json).

## Segurança e privacidade

- **A página não dá ordens ao modelo.** Um site pode esconder instruções no texto para forçar uma resposta. A extensão ignora texto escondido, trata tudo o que vem da web como dado e impede que uma fonte se passe por outra. O arquivo [eval/ataques.mjs](eval/ataques.mjs) tem 6 ataques desse tipo, e nenhum mudou a resposta na versão atual. São exemplos, não uma garantia: texto disfarçado só pela cor ou pela transparência ainda é lido.
- **As chaves de API ficam só no navegador.** Elas vão direto para o provedor escolhido, e nenhum script de página consegue ler.
- **O texto da página vai para o provedor do modelo.** Evite usar em páginas com dados pessoais ou internos.
- **Permissões.** A extensão pede acesso aos sites porque precisa ler a página em que você clica em Verificar e abrir as fontes. O texto da página só é lido depois do clique.

## Limites

- O teste usa frases curtas em inglês sobre assuntos da Wikipedia. Em notícias, em português e em outros temas o acerto pode ser diferente.
- A conta usa as respostas da base como estão. Em 4 dos 7 erros quem está errada é a base, que marca como falso, por exemplo, que Júlio César nasceu depois de 150 a.C.
- O modelo sem fontes foi bem provavelmente porque a base é pública, antiga e feita a partir da Wikipedia, textos que ele já deve ter lido no treino. Isso não foi testado.
- O código garante que o trecho citado existe na fonte. Se o trecho prova mesmo a resposta, quem julga é o modelo, e ele pode errar.
- Só com a Wikipedia, fatos recentes ou muito específicos costumam ficar inconclusivos. Nas páginas reais, 34 das 79 afirmações ficaram assim.
- "Refutada" quer dizer que a fonte diz outra coisa, e não que a página esteja errada. A fonte também pode errar ou medir de outro jeito.
- A confiança mostrada em cada resposta é a que o modelo declara.
- A leitura vai até 12.000 caracteres e cobre os fatos escolhidos, não cada frase. O painel avisa quando a leitura foi parcial. Para conferir outra parte, selecione o trecho.
- Os formatos da OpenRouter, da OpenAI e do Gemini foram conferidos na documentação e com chaves inválidas, não com uma chave válida. A avaliação usou só o Claude Haiku 5.5.

## Como instalar

Precisa do Chrome 116 ou mais novo e de uma chave de API de um provedor de modelos. O uso é cobrado pelo provedor.

1. Baixe o ZIP da [última versão](https://github.com/ArthurGoon/ClaimCheck/releases/latest) e extraia, ou clone o repositório.
2. Abra `chrome://extensions`, ative o **Modo do desenvolvedor** e clique em **Carregar sem compactação**.
3. Escolha a pasta que contém o `manifest.json`.
4. Clique no ícone do ClaimCheck, escolha o provedor, cole a chave e clique em **Testar conexão**.

O provedor mais simples é a [OpenRouter](https://openrouter.ai/settings/keys): uma chave dá acesso a modelos de várias empresas. Anthropic, OpenAI e Gemini também funcionam. Para buscar além da Wikipedia, inclua nas configurações uma chave da [Tavily](https://app.tavily.com/) ou do [Brave Search](https://api-dashboard.search.brave.com/).

| Configuração | Verificação em andamento | Fontes de uma afirmação |
|---|---|---|
| ![Configuração inicial](docs/configuracao.png) | ![Verificação em andamento](docs/progresso.png) | ![Fontes abertas](docs/claimcheck-fontes.png) |

<sub>Nesta tabela e na imagem da extensão ao lado do artigo, a página e as fontes são reais e as respostas do modelo são um roteiro de teste. As respostas reais estão na [demonstração](https://arthurgoon.github.io/ClaimCheck/) e nas duas primeiras imagens.</sub>

## Para desenvolver

São arquivos JavaScript simples, sem build e sem dependências. A pasta `lib/` funciona igual no navegador e no Node, então os testes e a avaliação usam o código da extensão.

```bash
npm test                # 106 testes, sem rede
npm run check           # sintaxe
npm run test:e2e        # 27 verificações no Chrome, com a extensão e a busca reais
npm run build:demo      # refaz a demonstração em docs/
npm run test:demo       # 35 verificações da demonstração, no tamanho de computador e de celular
```

Para repetir a avaliação com a sua chave:

```bash
ANTHROPIC_API_KEY=... node eval/run.mjs --provider anthropic --dataset eval/fever_novas.json
ANTHROPIC_API_KEY=... node eval/paginas.mjs --provider anthropic
ANTHROPIC_API_KEY=... node eval/ataques.mjs --provider anthropic
```

| Pasta | Conteúdo |
|---|---|
| `background.js`, `content.js`, `sidepanel.*` | a extensão: leitura da página, painel e destaque do trecho |
| `lib/` | extração das afirmações, busca, resposta do modelo e conferência das citações |
| `eval/` | afirmações do teste, respostas gravadas e scripts da avaliação |
| `docs/` | demonstração e [registro da validação](docs/VALIDACAO.md) |
| `test/`, `scripts/` | testes automatizados e montagem da demonstração |

Mudanças de cada versão no [CHANGELOG](CHANGELOG.md). Para contribuir ou relatar um problema, veja o [CONTRIBUTING](CONTRIBUTING.md) e nunca inclua chaves de API.

## Licença

Código sob [MIT](LICENSE). As afirmações em `eval/fever*` vêm do [FEVER](https://fever.ai/dataset/fever.html) (CC BY-SA 3.0), e os trechos das fontes, da Wikipedia (CC BY-SA 4.0). Inter e Noto Serif Display usam a [SIL Open Font License](fonts/OFL.txt), e TeX Gyre, a [GUST Font License](docs/fontes/GUST-FONT-LICENSE.txt).

<details>
<summary>English summary</summary>

ClaimCheck is a Chrome extension that fact-checks the page you are reading. A language model extracts the factual claims, the extension searches Wikipedia (and optionally the open web), and each claim gets a verdict (confirmed, refuted or inconclusive) with the exact source passage and link. The code checks that the quoted passage really exists in the source; otherwise the verdict becomes inconclusive.

On 160 unseen true or false claims from FEVER, a public fact-checking dataset, it got 128 right (80%, 95% interval 73% to 85%), abstained on 25 and contradicted the label on 7. When it gave a verdict, it was right about 95% of the time. That figure leaves out 80 other claims the dataset marks as lacking evidence, where it still gave a verdict on 38. The same model with no sources got 138 right (86%), so on this dataset the search did not raise accuracy: what it adds is evidence the reader can check. [Try the recorded demo](https://arthurgoon.github.io/ClaimCheck/), no install or API key needed.

JavaScript, Manifest V3, structured output, no dependencies. Works with OpenRouter, Anthropic, OpenAI and Gemini using your own API key.

</details>
