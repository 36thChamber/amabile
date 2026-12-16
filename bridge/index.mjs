import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import pino from 'pino';
import makeWASocket,{Browsers,DisconnectReason,useMultiFileAuthState} from '@whiskeysockets/baileys';
import {commandEndpoint,ownAddresses,readCommand,submitCommand} from './commands.mjs';
import {startStatusPage} from './pairing.mjs';

const phone = (process.env.AMABILE_WHATSAPP_NUMBER ?? '').replace(/^\+/,'');
if (!/^\d{8,15}$/.test(phone)) throw new Error('Configure AMABILE_WHATSAPP_NUMBER com DDI e DDD.');
const config = {endpoint:commandEndpoint(process.env.AMABILE_SITE_URL),key:process.env.STOCK_BRIDGE_KEY,sitesToken:process.env.OAI_SITES_TOKEN};
if (!config.key || !config.sitesToken) throw new Error('Configure as credenciais do estoque e do Sites.');
const pair = process.argv.includes('--pair');
const started = Math.floor(Date.now()/1000);
const status = {state:'connecting',text:'Conectando ao WhatsApp…'};
const server = await startStatusPage(status);
const root = path.join(process.env.LOCALAPPDATA || path.join(homedir(),'.local','share'),'Amabile','WhatsAppEstoque');
await mkdir(root,{recursive:true,mode:0o700});
const marker = path.join(root,'session-id');
async function newSession() {
  const id = randomUUID();
  await writeFile(marker,id,{mode:0o600});
  return id;
}
let session;
try {session = (await readFile(marker,'utf8')).trim();} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!session && pair) session = await newSession();
if (!/^[\da-f-]{36}$/.test(session ?? '')) throw new Error('Inicie a ponte com --pair para vincular o celular.');
let auth = await useMultiFileAuthState(path.join(root,session));
if (pair && !auth.state.creds.account && auth.state.creds.me) {
  // A phone-code handshake interrupted before approval can leave a provisional
  // identity on disk. Use a new session so WA issues a fresh challenge.
  session = await newSession();
  auth = await useMultiFileAuthState(path.join(root,session));
}
if (!pair && !auth.state.creds.account) throw new Error('Aguardando o primeiro pareamento. Inicie com --pair.');
const logger = pino({level:'silent'});
let stopped = false, socket, retrySeconds = 1, queue = Promise.resolve();
const seen = new Map();
let completed = 0;
let requestedPhoneCode = false;
function resetStatus(text) { Object.assign(status,{text,code:null,qr:null}); }
function stop() {stopped = true; socket?.end(); server.close();process.exit(0);}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);

function connect() {
  let allowed;
  const current = makeWASocket({
    auth:auth.state,logger, browser:Browsers.windows('Chrome'),
    markOnlineOnConnect:false, syncFullHistory:false, shouldSyncHistoryMessage:() => false, emitOwnEvents:false
  });
  socket = current;
  current.ev.on('creds.update',auth.saveCreds);
  current.ev.on('connection.update',async update => {
    if (current !== socket || stopped) return;
    if (update.qr && !auth.state.creds.account && pair) {
      status.state = 'pairing';
      status.text = 'Abra o WhatsApp Business da Amabile no celular para vincular este computador.';
      status.qr = update.qr;
      if (!requestedPhoneCode) {
        requestedPhoneCode = true;
        try {
          const code = await current.requestPairingCode(phone);
          if (current === socket && !allowed && !stopped) status.code = code;
        } catch { /* The rotating QR remains available if phone-code pairing fails. */ }
      }
    }
    if (update.connection === 'open') {
      allowed = ownAddresses(current.user,phone);
      if (!allowed) {
        stopped = true;
        status.state = 'wrong-account';
        resetStatus('O celular conectado não corresponde ao número configurado da Amabile. Reinicie o pareamento com a conta correta.');
        await newSession();
        await current.logout().catch(() => current.end());
        return;
      }
      retrySeconds = 1;
      status.state = 'connected';
      resetStatus('Conectado. Envie “saldo brownie tradicional” em Mensagem para você para confirmar a conexão com o cardápio.');
    }
    if (update.connection !== 'close' || stopped) return;
    socket = undefined;
    allowed = null;
    const reason = update.lastDisconnect?.error?.output?.statusCode;
    if ([DisconnectReason.loggedOut,DisconnectReason.badSession,DisconnectReason.forbidden,DisconnectReason.multideviceMismatch,DisconnectReason.connectionReplaced].includes(reason)) {
      stopped = true;
      status.state = 'disconnected';
      if (reason !== DisconnectReason.connectionReplaced) await newSession();
      resetStatus('O WhatsApp encerrou a conexão (código '+reason+'). Feche a ponte e inicie o pareamento novamente.');
      return;
    }
    status.state = 'reconnecting';
    if (pair && !auth.state.creds.account && auth.state.creds.pairingCode) {
      // The phone code belongs to the closed connection. Resume QR pairing
      // without sending repeated WhatsApp notifications to the owner's phone.
      delete auth.state.creds.pairingCode;
      delete auth.state.creds.me;
      await auth.saveCreds();
    }
    resetStatus('Aguardando reconexão com o WhatsApp.');
    setTimeout(connect,1000*retrySeconds);
    retrySeconds = Math.min(60,retrySeconds*2);
  });
  current.ev.on('messages.upsert',({messages,type}) => {
    if (!allowed || (type !== 'notify' && type !== 'append')) return;
    for (const message of messages) {
      const now = Math.floor(Date.now()/1000);
      const input = readCommand(message,allowed,started,now);
      if (!input || seen.has(input.id)) continue;
      for (const [id,when] of seen) if (when < now-360) seen.delete(id);
      seen.set(input.id,now);
      // Serialize production and sale commands. The server persists command IDs
      // for deduplication across local restarts and network retries.
      queue = queue.then(async () => {
        if (current !== socket || !allowed) {seen.delete(input.id); return;}
        const result = await submitCommand(input,config);
        completed++;
        const reply = 'Amabile • '+result;
        if (current === socket && allowed) await current.sendMessage(phone+'@s.whatsapp.net',{text:reply});
        status.confirmed = completed;
        resetStatus('Conectado. Comandos processados nesta sessão: '+completed+'. Confira o resultado na conversa consigo mesma.');
      }).catch(() => {status.text='Confira o saldo no painel. A última resposta não pôde ser entregue no WhatsApp.';});
    }
  });
}
connect();
console.log('Conexão do estoque disponível em http://127.0.0.1:4175/');

