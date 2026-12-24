# Validação

Versão 1.4.0, 23 de dezembro de 2026, com Node 24.21.0 e Google Chrome 157 no Linux.

| Verificação | Resultado |
|---|---|
| `npm test` | 106 de 106 |
| `npm run check` | 50 arquivos sem erro |
| `npm run test:e2e` | 27 de 27 |
| `npm run test:demo` | 37 de 37 |
| FEVER, verdadeiras ou falsas | 128 de 160 (80,0%, intervalo de 95% de 73,1% a 85,5%) |
| FEVER, três classes | 170 de 240 (70,8%), macro-F1 de 0,70 |
| 24 afirmações em português e inglês | 24 de 24 |
| 16 páginas de sites diferentes | 16 lidas, 79 afirmações, 78 trechos localizados na página |
| 6 ataques de instrução escondida (`eval/ataques.mjs`) | 6 sem efeito na resposta |

As avaliações com modelo usaram o Claude Haiku 5.5, por um cliente local, e busca só na Wikipedia.

## FEVER

As 240 afirmações foram sorteadas com semente fixa por `eval/amostra_fever.py`, 80 de cada tipo. Ficaram de fora as afirmações e os artigos usados nas rodadas anteriores. A versão foi fechada antes de rodar, e cada afirmação foi avaliada uma vez.

| Gabarito | Confirmada | Refutada | Inconclusiva |
|---|---:|---:|---:|
| Verdadeira | 66 | 5 | 9 |
| Falsa | 2 | 62 | 16 |
| Sem evidência | 16 | 22 | 42 |

O número principal, com as 160 verdadeiras ou falsas, foi definido antes de rodar. A classe "sem evidência" fica à parte porque o gabarito dela se refere à Wikipedia de 2017.

- **Quando confirma ou refuta:** 128 certas em 135 (94,8%, intervalo de 89,7% a 97,5%).
- **Confiança declarada:** com 90% ou mais, 88 certas em 90. Abaixo disso, 40 em 45.
- **As 7 respostas contrárias:** em 4 quem erra é a base e em 3 é a extensão. O motivo de cada uma está em `eval/fever_novas_erros.json`. A conta principal usa a base como está.
- **Citações:** todas as frases citadas existiam na fonte, e nenhuma busca falhou.

## Comparação nas mesmas 160 afirmações

| | Certas | Não decidiu | Erradas |
|---|---:|---:|---:|
| 1.4.0 | 128 (80,0%) | 25 | 7 |
| 1.3.0 | 123 (76,9%) | 30 | 7 |
| Só o modelo, sem fontes | 138 (86,3%) | 14 | 8 |

| Comparação | Só a 1.4.0 acertou | Só a outra acertou | Diferença | Intervalo de 95% | p (McNemar exato) |
|---|---:|---:|---:|---:|---:|
| Com a 1.3.0 | 13 | 8 | +3,1 pontos | −2,5 a +8,7 | 0,38 |
| Com o modelo sem fontes | 13 | 23 | −6,3 pontos | −13,5 a +1,0 | 0,13 |

Nenhuma das duas diferenças passa da margem de erro. Na rodada da 1.3.0, a Wikipedia estava sobrecarregada e recusou parte das buscas em 52 das 160 afirmações, o que também pesa no resultado dela.

A 1.3.0 tinha feito 136 de 160 (85,0%) em outra amostra, `eval/fever.json`. São afirmações diferentes, então os dois números não se comparam diretamente.

O modelo sem fontes foi bem provavelmente porque a base é pública, antiga e feita a partir da Wikipedia. Isso não foi testado.

| Arquivo | Conteúdo |
|---|---|
| `eval/fever_novas_resultado.json` | respostas da 1.4.0, com explicação, trecho e fontes |
| `eval/fever_novas_v130.json` | respostas da 1.3.0 nas mesmas afirmações |
| `eval/fever_novas_sem_busca.json` | respostas do modelo sem fontes |
| `eval/fever_ajuste.json` | 100 afirmações usadas durante o desenvolvimento da 1.4.0 |
| `eval/fever_resultado.csv` | respostas da 1.2.0 e da 1.3.0 na amostra anterior |

## O que o teste de ponta a ponta percorre

O teste carrega a extensão de verdade no Chrome, abre um artigo da Wikipedia e faz a busca real. As respostas do modelo são simuladas. Ele confere:

- configuração inicial, troca de provedor pelo prefixo da chave e recusa de uma chave falsa pela OpenRouter real;
- resultado completo com trecho da fonte, filtros por veredito, foco e setas do teclado;
- "Mostrar na página", leitura só da seleção e aviso de leitura parcial;
- queda da Tavily, com o resultado saindo só com a Wikipedia;
- cancelamento, páginas internas do navegador, modo escuro e painel de 320 px.

A lista completa está em `docs/e2e-checks.json`. O teste da demonstração abre `docs/` em 1240 e 390 px, checa cada frase das 16 páginas, abre cada uma das 160 marcas, compara os números das quatro perguntas com `eval/` e procura rolagem lateral e erro no console.

## O que ainda não foi testado

- Uso contínuo com chave válida da OpenRouter, da OpenAI e do Gemini.
- Acerto com Tavily ou Brave ligados.
- Acerto em notícias recentes, que a Wikipedia ainda não cobre.
- Resistência a ataques além dos 6 exemplos.
