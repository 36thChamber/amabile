# Estoque pelo WhatsApp da Amabile

A ponte recebe comandos enviados no WhatsApp Business, em **Mensagem para você**, e retorna a resposta do cardápio nessa mesma conversa. Usa [Baileys](https://github.com/WhiskeySockets/Baileys), uma implementação independente do WhatsApp Web. O computador com a ponte precisa permanecer ligado e conectado. A sessão pode precisar de novo pareamento se o WhatsApp desconectar o aparelho.

## Conectar

Requer Node.js 22.13 ou mais recente e npm. Dentro de `bridge/`, execute `npm ci` para instalar as versões registradas e `npm test` para verificar o filtro da conversa e o envio autenticado. No Windows, o inicializador protegido está em `scripts/start-stock-bridge.ps1` na raiz do repositório.

A ponte lê `AMABILE_SITE_URL` (origem HTTPS exata do cardápio), `AMABILE_WHATSAPP_NUMBER` (número da empresa com DDI e DDD), `STOCK_BRIDGE_KEY` (chave do estoque) e `OAI_SITES_TOKEN` (acesso ao site privado). A sessão do aparelho fica no perfil local do usuário em `Amabile/WhatsAppEstoque`, fora do projeto.

Na primeira conexão, use `node index.mjs --pair` com o ambiente configurado. Abra `http://127.0.0.1:4175/` nesse computador. No WhatsApp Business da Amabile, escolha **Aparelhos conectados → Conectar um aparelho** e leia o QR da tela. Se uma tentativa falhar, gere um novo QR na mesma página. Ela informa quando o aparelho estiver conectado. Para retomar uma sessão vinculada, utilize `node index.mjs` com o mesmo ambiente. Para encerrar a ponte em primeiro plano, pressione Ctrl+C.

A conferência usa o identificador da conta autenticada. Se o número cadastrado tiver um formato diferente, a ponte consulta o WhatsApp para verificar se ele corresponde àquela conta. Isso permite lidar com números brasileiros que o serviço ainda identifica pelo formato antigo. Uma falha de consulta mantém o estoque protegido até que a identidade seja confirmada.

## Testar pelo celular

Abra o chat com o próprio número e envie **saldo brownie tradicional**. O retorno começa com **Amabile •**. Esta consulta preserva o estoque. Para contar os produtos, use o nome exibido no painel e uma quantidade inteira, por exemplo:

- `estoque brownie tradicional 20` define a contagem em 20.
- `produzi brownie tradicional 6` soma seis unidades.
- `vendi brownie tradicional 2` baixa duas unidades.

O teste de conexão está concluído quando o saldo ou a indicação de que o produto ainda está sem contagem aparecer na conversa. Antes de repetir um lançamento cuja confirmação não chegou, confira o saldo e o histórico do painel.

A ponte confere o número vinculado, o remetente e a conversa de destino. Envia ao site somente o comando de estoque com um identificador derivado da mensagem. Reentregas da mesma mensagem têm o mesmo identificador. Mensagens de histórico anteriores à inicialização e eventos de mais de cinco minutos são ignorados. Cada operação com saldo é registrada pelo sistema de estoque do site.

