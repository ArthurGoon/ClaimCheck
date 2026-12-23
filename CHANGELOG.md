# Changelog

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
