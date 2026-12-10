# Amabile — site e cardápio online

Landing page estática para apresentar os produtos e os canais de contato da Amabile Doces Artesanais.

O cardápio em `cardapio/` reúne brownies, brigadeiros e bombons com busca por sabor, categorias, seleção de caixa e uma sacola editável. A página institucional permanece na raiz e agora inclui um link para o cardápio.

## Cardápio: executar e verificar

Requer Node.js 18 ou posterior, sem instalar dependências. Execute na pasta do repositório:

```bash
node --test tests/menu.test.mjs
node scripts/build-menu.mjs
node scripts/serve-menu.mjs
```

A prévia estará em `http://127.0.0.1:4173`. Encerre o servidor com Ctrl+C. Ele serve somente `dist/`, na interface local, e valida os caminhos solicitados para impedir acesso a arquivos fora dessa pasta.

O build copia `index.html`, `menu.css`, `menu.js`, `catalog.mjs` e as imagens utilizadas para `dist/`. Ajusta os caminhos das imagens para hospedar o cardápio na raiz, sem modificar os arquivos de origem. A pasta gerada não é versionada; pode ser recriada a qualquer momento. A configuração de hospedagem está em `.openai/hosting.json`.

## Dados e manutenção do cardápio

- `cardapio/catalog.mjs`: nomes, descrições, sabores, preços em centavos e WhatsApp comercial. Edite este arquivo para atualizar as ofertas.
- `cardapio/index.html` e `cardapio/menu.css`: estrutura e identidade visual do cardápio.
  O bloco de encomendas usa colunas para alinhar ícone, texto e contato no computador; no celular, o contato fica abaixo, alinhado ao texto.
- `cardapio/menu.js`: busca, categorias, detalhes de produto, quantidades, sacola e mensagem do pedido.
- `scripts/build-menu.mjs`: empacotamento estático sem dependências.
- `scripts/serve-menu.mjs`: servidor de prévia local.
- `tests/menu.test.mjs`: preços reais, opções, totais, restauração segura da sacola e conteúdo da mensagem.

Os preços e sabores vieram do cardápio fornecido pelo proprietário no chat **Plano de crescimento da Amabile**, em dezembro de 2026: seis brownies a R$ 15; bombom de morango a R$ 10; tradicionais com 50/100 unidades a R$ 120/R$ 240; gourmet com 50/100 unidades a R$ 180/R$ 360; bomba de Ninho com Nutella a R$ 22. Tortas, cookies e personalizações ficam sob consulta. Noz-pecã e avelã não foram acrescentadas como ofertas, pois apareceram somente como cenários de custo sem preço de venda confirmado.

A organização em categorias, busca e carrinho se inspira no cardápio [Aurora Maria Doces no InstaDelivery](https://instadelivery.com.br/auroramariadoces). Marca, fotos e contato comercial vêm deste repositório da Amabile; nenhum produto ou fotografia da referência foi copiado. As fotos representam a produção da marca e podem não corresponder exatamente ao sabor selecionado. A apresentação é confirmada no atendimento.

Não foram inventados peso, estoque, prazo de produção, horários, pedido mínimo ou taxa de entrega. O subtotal considera apenas os produtos. Disponibilidade, entrega ou retirada e pagamento são combinados com a Amabile.

## Privacidade e pedido

A sacola é guardada somente no `localStorage` do navegador, para sobreviver a um recarregamento. Não há servidor de pedidos, conta de cliente, rastreamento, cobrança ou envio automático. Os preços armazenados pelo navegador são ignorados na restauração; o catálogo atual determina os valores.

**Continuar no WhatsApp** abre uma mensagem preenchida no número comercial já publicado pela Amabile. O visitante revisa e envia a mensagem por conta própria. Adicionar à sacola não confirma uma encomenda nem realiza pagamento. Evite inserir dados pessoais sensíveis nas observações; nenhum e-mail privado da gestão foi incluído no código.

## Abrir localmente

Na pasta do projeto, execute:

```bash
python3 -m http.server 8080
```

Depois acesse `http://localhost:8080`.

## Estrutura

- `index.html`: conteúdo e estrutura da página
- `styles.css`: identidade visual e responsividade
- `script.js`: menu, animações, galeria e links personalizados para o WhatsApp
- `assets/images/`: logo e fotos selecionadas dos produtos

O site institucional e o cardápio são estáticos, sem dependências de pacotes. A landing e o caminho `cardapio/` podem ser servidos diretamente por GitHub Pages, Cloudflare Pages ou Netlify. O build acima gera uma distribuição independente do cardápio para a hospedagem Sites.
