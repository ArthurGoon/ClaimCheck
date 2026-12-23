# Validação

Versão 1.3.0, 23 de dezembro de 2026, com Node 24.21.0 e Google Chrome 157 no Linux.

| Verificação | Resultado |
|---|---|
| `npm test` | 90 de 90 |
| `npm run check` | 39 de 39 arquivos |
| `npm run test:e2e` | 25 de 25 |
| FEVER, verdadeiras ou falsas | 136 de 160 (85,0%) |
| FEVER, três classes | 170 de 240 (70,8%), macro-F1 de 0,69 |
| 24 afirmações em português e inglês | 24 de 24 |
| 16 páginas de sites diferentes | 16 lidas, 78 afirmações, 77 trechos localizados |

As avaliações com modelo usaram o Claude Haiku 5.5, por um cliente local, e busca só na Wikipedia.

## FEVER

| Gabarito | Confirmada | Refutada | Inconclusiva |
|---|---:|---:|---:|
| Verdadeira | 69 | 4 | 7 |
| Falsa | 5 | 67 | 8 |
| Sem evidência | 20 | 26 | 34 |

O número principal, com as 160 verdadeiras ou falsas, foi definido antes de rodar. A classe "sem evidência" fica à parte porque o gabarito dela se refere à Wikipedia de 2017.

Dos 9 vereditos errados, parte vem de frases ambíguas da própria base, como "Bad Romance foi uma das ações mais vendidas de todos os tempos" ("stocks" no original) e "George III do Reino Unido teve experiências", marcada como falsa. Outros são erros do modelo, como confirmar 1962 para a fundação da Yves Saint Laurent quando os artigos também citam 1961.

O sorteio está em `eval/amostra_fever.py`, com semente fixa, e as respostas, em `eval/fever_resultado.csv`.

## O que o teste de ponta a ponta percorre

O teste carrega a extensão de verdade no Chrome, abre um artigo da Wikipedia e faz a busca real. As respostas do modelo são simuladas. Ele confere:

- configuração inicial, troca de provedor pelo prefixo da chave e recusa de uma chave falsa pela OpenRouter real;
- resultado completo com fontes, filtros por veredito, foco e setas do teclado;
- "Mostrar na página", leitura só da seleção e aviso de leitura parcial;
- queda da Tavily, com o resultado saindo só com a Wikipedia;
- cancelamento, páginas internas do navegador, modo escuro e painel de 320 px.

A lista completa está em `docs/e2e-checks.json`.

## O que ainda não foi testado

- Uso contínuo com chave válida da OpenRouter, da OpenAI e do Gemini.
- Acerto com Tavily ou Brave ligados.
- Acerto em notícias recentes, que a Wikipedia ainda não cobre.
