# Changelog

## 1.4.0 (2026-12-23)

- Toda confirmação ou recusa mostra o trecho da fonte que a sustenta. O código confere se o trecho existe na fonte citada; se não existir, a resposta vira inconclusiva.
- Silêncio das fontes não conta como contradição, e divergência entre elas no ponto que decide vira inconclusiva.
- Proteção contra páginas que tentam dar ordens ao modelo: texto escondido não é lido, e uma fonte não consegue se passar por outra. `eval/ataques.mjs` testa 6 casos.
- Leitura das fontes em tempo previsível, mesmo com páginas enormes ou HTML malfeito.
- As fontes são abertas sem cookies, e endereços de rede interna ficam de fora.
- Busca sobrecarregada na Wikipedia é repetida; se continuar assim, o painel diz que a busca falhou, em vez de "nenhuma fonte".
- Menos permissões: a de abas (`tabs`) saiu do manifesto.
- Letras maiores e textos mais diretos no painel.
- Avaliação em 240 afirmações novas do FEVER, fora do desenvolvimento: 128 de 160 nas verdadeiras ou falsas (80%). Nas mesmas 160, a 1.3.0 fez 123, diferença dentro da margem de erro.
- Demonstração em `docs/`, com resultados gravados.

## 1.3.0 (2026-12-23)

- A busca na Wikipedia lê o artigo inteiro e guarda os trechos ligados à afirmação. Antes, lia só a introdução.
- A busca procura também o segundo nome próprio da frase.
- Avaliação em 240 afirmações do FEVER: 85% de acerto nas verdadeiras ou falsas, contra 57,5% na versão 1.2.0.
- Verificação completa em 16 páginas de sites diferentes, com `eval/paginas.mjs`.
- Artigos já lidos são reaproveitados entre as afirmações, com no máximo 4 pedidos simultâneos à Wikipedia.
- 90 testes automatizados.

## 1.2.0 (2026-11-09)

- Filtros por veredito, navegação por teclado, modo escuro e painéis de até 320 px.
- Aviso quando a leitura cobre só o começo do texto. Página e seleção usam o mesmo limite de 12 mil caracteres.
- Corrigido o corte do texto em 9 mil caracteres antes de chegar ao modelo.
- Chaves antigas não reaparecem depois de apagadas.
