# Amabile — site e cardápio online

Landing page estática para apresentar os produtos e os canais de contato da Amabile Doces Artesanais.

O cardápio em `cardapio/` reúne brownies, brigadeiros e bombons com busca por sabor, categorias, seleção de caixa e uma sacola editável. A página institucional permanece na raiz e inclui um link para o cardápio.

## Cardápio: executar e verificar

O cardápio com estoque requer Node.js 24. Na raiz do repositório, execute:

```bash
npm ci
npm run build
npm test
npm start
```

A prévia estará em `http://127.0.0.1:4173`, com o painel em `/estoque/`. Ela executa o mesmo Worker usado em produção, com SQLite em memória e um administrador de teste. Só aceita conexões locais. As contagens da prévia são descartadas quando o processo termina (Ctrl+C).

O build seleciona as páginas, estilos e imagens do catálogo e usa esbuild para empacotar o Worker em `dist/server/index.js`. O Worker serve os arquivos selecionados e a API do estoque na mesma origem. O Sites aplica as migrações SQL de `drizzle/` no banco D1 associado ao nome `DB`. A pasta `dist/` é gerada e pode ser recriada.

## Estoque e WhatsApp

Entre em `/estoque/` com a conta de gestão configurada no Sites. Escolha o produto e sabor e use **Definir saldo** para registrar a primeira contagem de doces prontos. Depois, **Registrar produção** soma unidades e **Registrar venda** desconta unidades. Uma caixa de 50 do mesmo sabor representa 50 unidades. Cada sabor de uma caixa mista tem sua própria baixa. O cardápio indica a disponibilidade para o sabor e o tamanho da caixa escolhidos. Ao tocar em WhatsApp, o cliente está consultando um pedido. A gestão registra a venda confirmada.

O saldo permanece desconhecido até a primeira contagem. O histórico mostra até 50 movimentos concluídos. A API usa o identificador de cada comando para evitar alterações duplicadas. Quantidades negativas, sabores ambíguos e vendas acima do saldo são recusados. Os testes em `tests/inventory.test.mjs` exercitam as regras usando SQLite.

Clientes abrem o cardápio sem login. A consulta pública `GET /api/availability` devolve o produto, o sabor e um indicador por opção de venda, na ordem do catálogo. O indicador é `true` para pronta entrega, `false` quando não há doces suficientes para aquela unidade ou caixa e `null` quando falta confirmar. A quantidade escolhida na sacola faz parte do pedido e é confirmada pelo WhatsApp.

O servidor exige uma conta de gestão para abrir `/estoque/`, consultar os saldos em `GET /api/stock` ou ler o histórico em `GET /api/stock/history`. Cada conta autorizada pode registrar movimentos em `POST /api/stock/command`. A ponte do WhatsApp também pode registrar movimentos com sua própria credencial, `STOCK_BRIDGE_KEY`.

Configure a conta principal nos segredos do Sites com `STOCK_ADMIN_EMAIL` ou `STOCK_ADMIN_ID`. Para autorizar outra pessoa, defina o segredo opcional `STOCK_ADMIN_SECOND_EMAIL` com o e-mail que ela usa no ChatGPT e publique a versão com essa configuração. Cada pessoa entra em `/estoque/` com sua própria conta. Para retirar o acesso adicional, remova o segundo segredo e publique novamente.

Para verificar o acesso no site publicado, defina `AMABILE_SITE_URL` com a origem HTTPS e execute `node scripts/check-menu-access.mjs` com Node.js 24. A verificação solicita o cardápio como visitante, confere os campos públicos e testa os bloqueios da administração com uma consulta de saldo. Ela só lê dados. Em uma publicação ainda privada, use `--service-access` e a credencial `OAI_SITES_TOKEN` correspondente àquela origem para verificar o Worker antes de abrir o site.

A ponte em `bridge/` roda em um computador conectado. Ela usa o WhatsApp Web como aparelho vinculado e aceita comandos da conversa da Amabile consigo mesma. Para preparar no Windows, rode `npm ci --prefix bridge` e `pwsh -File scripts/configure-stock-bridge.ps1`. No campo protegido, informe um objeto JSON com as chaves `AMABILE_SITE_URL`, `AMABILE_WHATSAPP_NUMBER` (DDI e DDD), `STOCK_BRIDGE_KEY` e `OAI_SITES_TOKEN` (credencial de acesso de serviço do próprio site). O configurador guarda as credenciais protegidas pelo Windows na conta atual, fora do repositório.

Use `pwsh -File scripts/start-stock-bridge.ps1 -Check` para verificar a ligação com o estoque. Na primeira utilização, rode `pwsh -File scripts/start-stock-bridge.ps1 -Pair` e abra `http://127.0.0.1:4175/` nesse computador. No WhatsApp Business, use **Aparelhos conectados → Conectar um aparelho**. Se precisar tentar novamente, gere um novo QR na página de vinculação. Depois de vincular, envie `saldo brownie tradicional` na conversa **Mensagem para você**. A resposta inclui o saldo ou indica que a contagem ainda não foi feita. Para retomar uma sessão já vinculada, execute o mesmo script sem opções. O computador e a ponte precisam estar ligados para receber comandos.

## Dados e manutenção do cardápio

- `cardapio/catalog.mjs`: nomes, descrições, sabores, preços em centavos e WhatsApp comercial. Edite este arquivo para atualizar as ofertas.
- `cardapio/index.html` e `cardapio/menu.css`: estrutura e identidade visual do cardápio.
  O bloco de encomendas usa colunas para alinhar ícone, texto e contato no computador; no celular, o contato fica abaixo, alinhado ao texto.
- `cardapio/menu.js`: busca, categorias, detalhes de produto, quantidades, sacola e mensagem do pedido.
- `cardapio/photos.mjs`: imagens selecionadas para os brownies e a capa.
- `scripts/build-menu.mjs`: empacotamento estático sem dependências.
- `scripts/serve-menu.mjs`: servidor de prévia local.
- `tests/menu.test.mjs`: preços reais, opções, totais, restauração segura da sacola e conteúdo da mensagem.
- `tests/photos.test.mjs`: integridade das imagens de origem e de build, seleção aprovada e exclusão de fotos privadas e metadados.

Os preços e sabores vieram do cardápio fornecido pelo proprietário no chat **Plano de crescimento da Amabile**, em dezembro de 2026: seis brownies a R$ 15; bombom de morango a R$ 10; tradicionais com 50/100 unidades a R$ 120/R$ 240; gourmet com 50/100 unidades a R$ 180/R$ 360; bomba de Ninho com Nutella a R$ 22. O catálogo passou a incluir também Blondie, Brookie e Brownie de confete pelo mesmo preço unitário dos demais brownies. Cada um tem saldo próprio no estoque e pode ser consultado por nome, por exemplo com `saldo Brookie`. Tortas, cookies e personalizações ficam sob consulta. Noz-pecã e avelã não foram acrescentadas como ofertas, pois apareceram somente como cenários de custo sem preço de venda confirmado.

A organização em categorias, busca e carrinho se inspira no cardápio [Aurora Maria Doces no InstaDelivery](https://instadelivery.com.br/auroramariadoces). Marca, fotos e contato comercial vêm deste repositório da Amabile; nenhum produto ou fotografia da referência foi copiado. As fotos representam a produção da marca e podem não corresponder exatamente ao sabor selecionado. A apresentação é confirmada no atendimento.

Não foram inventados peso, estoque, prazo de produção, horários, pedido mínimo ou taxa de entrega. O subtotal considera apenas os produtos. Disponibilidade, entrega ou retirada e pagamento são combinados com a Amabile.

## Fotos do cardápio

As fotos foram fornecidas pelo proprietário para uso no cardápio. A revisão do álbum encontrou **126 imagens únicas**, das quais nove ilustram os sabores de brownie. O Brookie usa a foto `album-118.jpg` e o Brownie de confete usa `album-125.jpg`. O Blondie usa a foto `album-122.jpg`. O cardápio enquadra o doce embalado do canto inferior direito na miniatura e na página de detalhes. Em `cardapio/catalog.mjs`, `imageCrop` indica a posição e o lado desse quadrado em pixels da imagem original. A capa reutiliza uma dessas fotos. Das duas novas fotos enviadas pelo proprietário, a primeira foi adicionada como `bomba-ninho-nutella.jpg` para a Bomba de Ninho com Nutella, com enquadramento que preserva a imagem inteira; a segunda, `brigadeiros-tradicionais.jpg`, ilustra os Brigadeiros tradicionais. Essas duas cópias preservam os arquivos recebidos, sem geração ou retoque. Os gourmet continuam usando `brigadeiros.jpg`. A versão `brigadeiro-chocolate-v2.png` e seu prompt em `docs/image-prompts/brigadeiro-tradicional-v2.txt` permanecem apenas como arquivo, sem uso no cardápio. O carrossel foi retirado a pedido do proprietário.

O manifesto `cardapio/photos.mjs` lista os nomes locais usados pelos brownies e pela capa; as demais imagens de produtos estão em `cardapio/catalog.mjs`. As outras fotos aprovadas permanecem versionadas como arquivo no repositório, e o build inclui somente as imagens referenciadas pelo cardápio. As imagens `album-001.jpg`, `album-038.jpg`, `album-068.jpg` e `album-123.jpg` não são publicadas, por conterem pessoa, interface, promoção antiga ou conversa privada. Links de compartilhamento, chaves de acesso ao álbum, caminhos pessoais e arquivos de revisão não são incluídos no site.

Os originais são preservados localmente, fora do repositório. O site recebe cópias JPEG com a composição completa e a proporção original. O script `scripts/export-menu-photos.ps1` desenha cada seleção em um novo bitmap para remover os metadados de origem, incluindo EXIF, antes da publicação; não modifica os originais e não amplia as imagens exportadas pelo navegador.

Para revisar uma nova exportação do navegador, os utilitários requerem **PowerShell no Windows e System.Drawing**, sem instalar pacotes. Execute na raiz do repositório, com diretórios fictícios substituídos pelas pastas locais correspondentes:

```powershell
pwsh -File scripts/prepare-album.ps1 -AnchorDirectory C:\work\exports\first-bundle -OutputDirectory C:\work\album-review
```

`prepare-album.ps1` recebe o primeiro diretório exportado pelo navegador, inspeciona as exportações seguintes, identifica imagens repetidas pelo SHA-256 e produz folhas de contato, cópias originais e um `map.json` local numerado. Ele não publica fotos nem faz solicitações de rede. Mantenha a pasta de revisão fora do repositório.

Após a revisão visual, exporte apenas os números aprovados. Por exemplo:

```powershell
& .\scripts\export-menu-photos.ps1 -ReviewDirectory C:\work\album-review -Indices @(2,3,4) -OutputDirectory assets/images
```

`export-menu-photos.ps1` recebe `ReviewDirectory`, `Indices` e `OutputDirectory` e grava apenas os JPEGs selecionados. Atualize o manifesto, execute o build e rode os testes antes de publicar. Os testes conferem os arquivos na origem e em `dist/`, a ausência das quatro imagens excluídas e a remoção de segmentos de metadados pessoais dos JPEGs publicados.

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
- `script.js`: menu, animações e links personalizados para o WhatsApp
- `assets/images/`: logo e fotos selecionadas dos produtos

A página institucional pode ser servida por um servidor estático. O estoque compartilhado requer o Worker com D1 em produção ou a prévia local descrita acima.
