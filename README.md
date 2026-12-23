# Compras e Estoque

O que comprar hoje, quanto e de quem: sugestão de compra explicada, cotação, ordem, recebimento conferido e um livro de estoque que não se edita.

**[Abrir no navegador](https://victormenegate.github.io/projetos/compras-estoque/)**, sem instalar nada. Feito com React, TypeScript, API REST em Node.js, SQL, testes automatizados, Docker e integração contínua.

![Uma prateleira por fornecedor, com cada produto em pé e o nível de estoque dentro dele; à direita, a nota com o pedido em montagem](docs/inicio.png)

A loja, os produtos, os fornecedores e as pessoas são fictícios. Não há integração com ERP, nota fiscal eletrônica nem e-mail: marcar uma ordem como enviada só registra a data, e as respostas da cotação são digitadas.

## O que faz

- **Comprar**: uma prateleira por fornecedor. A altura cheia de cada produto é o alvo de estoque; dentro aparecem o que há, o que está a caminho e o que entra no pedido, com o ponto de pedido marcado. A lista mostra o mesmo em dias. Abrir um produto mostra a conta inteira, e a nota ao lado soma o pedido.
- **Cotações**: solicitação, convite, respostas e mapa comparativo com três caminhos (melhor conjunto, menor preço por item, um fornecedor só) ou escolha à mão. Fechar gera uma ordem por fornecedor.
- **Ordens e chegadas**: rascunho editável, envio, agenda do que deve chegar, recebimento parcial e conferência da nota contra a contagem. Falta, avaria, sobra e preço diferente viram divergência com resolução.
- **Livro de estoque** com custo médio móvel, estorno e lançamento retroativo, com prévia do efeito antes de gravar.
- **Contagens** às cegas por corredor ou classe.
- **Curva ABC**, histórico de preço por fornecedor e prazo de entrega medido contra o combinado.

![Mapa de cotação com o conjunto escolhido](docs/cotacao.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com cinco meses de operação simulada na primeira vez.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo.

## Decisões técnicas

**O livro é imutável e o saldo é derivado.** `movimento` recusa UPDATE e DELETE por gatilho no banco. Quantidade, valor, saldo e custo médio de cada linha ficam em `posicao`, que é refeita do ponto em que um lançamento retroativo entra até o fim. O que veio antes não muda. Um lançamento que deixaria o saldo negativo em qualquer dia, mesmo no futuro dele, é recusado inteiro. O custo disso: um retroativo antigo reescreve muitas linhas e muda o custo de vendas já apuradas. Para impedir isso num período encerrado, há uma data de fechamento.

**O saldo guarda valor total, não custo unitário.** A saída leva a fração proporcional em centavos, e a que zera o estoque leva o resto. A soma das linhas sempre fecha com o saldo. O estorno fica colado ao original na ordem do livro e devolve o valor exato, não o médio do dia.

**A contagem é uma âncora.** Ela grava o saldo contado e a hora, não a diferença. Se depois aparece uma venda esquecida de antes da contagem, o ajuste é que encolhe, e o saldo contado continua valendo. Pelo mesmo motivo, vender entre contar e fechar não gera divergência falsa.

**A sugestão trata falta de dado como falta de dado.** Dia sem estoque sai da média, porque não vender o que não havia não é demanda zero. O prazo vem das últimas dez ordens do fornecedor quando há ao menos três entregas; antes disso vale o combinado. O estoque de segurança soma a variação da venda e a do prazo, `z × √(L·σd² + d²·σL²)`, com `z` do nível de serviço da classe ABC.

**O menor preço por item nem sempre é a menor compra.** `src/core/cotacao.ts` testa todos os grupos de até oito fornecedores (255 no máximo), contando frete, caixa fechada e pedido mínimo. Sem pedido mínimo o resultado é ótimo, e um teste o compara com a busca em todas as combinações. Com pedido mínimo é uma aproximação: não tenta deslocar um item mais caro só para completar o mínimo de alguém.

O que ele não resolve:

- A fórmula supõe demanda aproximadamente normal e estável. Não há sazonalidade nem tendência, e item de venda muito rara fica mal servido.
- Ordem atrasada é tratada como se chegasse amanhã, com aviso do atraso.
- Há um só depósito, sem lote, validade ou reserva. Quantidades são inteiras.
- Crédito por diferença de preço fica registrado, mas não altera o custo da entrada.
- Não há login: o nome de quem opera é informado em cada ação.

## Estrutura

```
src/core/     regras puras: livro, reposição, cobertura, ABC, cotação e recebimento
src/server/   esquema, semente, serviços e rotas (Hono + SQLite)
src/web/      telas em React; cotação e conferência usam o mesmo core da API
src/demo/     adaptador de banco para o navegador
tests/        regras e API
```

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
