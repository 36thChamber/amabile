import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import pino from 'pino';
import makeWASocket,{Browsers,DisconnectReason,useMultiFileAuthState} from '@whiskeysockets/baileys';
import {commandEndpoint,verifiedAddresses,readCommand,submitCommand} from './commands.mjs';
import {startStatusPage} from './pairing.mjs';

const phone = (process.env.AMABILE_WHATSAPP_NUMBER ?? '').replace(/^\+/,'');
if (!/^\d{8,15}$/.test(phone)) throw new Error('Configure AMABILE_WHATSAPP_NUMBER com DDI e DDD.');
const config = {endpoint:commandEndpoint(process.env.AMABILE_SITE_URL),key:process.env.STOCK_BRIDGE_KEY,sitesToken:process.env.OAI_SITES_TOKEN};
if (!config.key || !config.sitesToken) throw new Error('Configure as credenciais do estoque e do Sites.');
const pair = process.argv.includes('--pair');
const started = Math.floor(Date.now()/1000);
const status = {state:'connecting',text:'Conectando ao WhatsApp…'};
const server = await startStatusPage(status,{retry:retryPairing, phoneCode:requestPhoneCode});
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
let reconnectTimer;
function show(state, text, canRetry = false) {
  Object.assign(status,{state, text, canRetry, qr:null, code:null});
}

function stop() {
  stopped = true;
  clearTimeout(reconnectTimer);
  socket?.end();
  server.close();
  process.exit(0);
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);

// Each manual retry gets its own key directory. Detach the old socket and
// cancel its timer first: late events cannot overwrite the new QR or status.
async function retryPairing() {
  if (!pair || !status.canRetry || stopped) return false;
  show('resetting','Preparando um novo QR…');
  clearTimeout(reconnectTimer);
  const old = socket;
  socket = undefined;
  old?.end();
  try {
    session = await newSession();
    auth = await useMultiFileAuthState(path.join(root,session));
    retrySeconds = 1;
    connect();
    return true;
  } catch {
    show('disconnected','Não foi possível preparar o QR. Tente novamente.',true);
    return false;
  }
}

// Using a phone code changes the WhatsApp handshake. Request one only when
// selected on this computer; ordinary QR scanning stays independent.
async function requestPhoneCode() {
  const current = socket;
  if (!pair || !current || status.state !== 'pairing' || !status.qr) return false;
  show('requesting-code','Solicitando um código ao WhatsApp…',true);
  try {
    const code = await current.requestPairingCode(phone);
    if (current !== socket || status.state !== 'requesting-code') return false;
    show('phone-code','Digite o código no WhatsApp Business da Amabile.',true);
    status.code = code;
    return true;
  } catch {
    if (current === socket && status.state === 'requesting-code') {
      show('disconnected','Não foi possível obter o código. Gere um novo QR.',true);
    }
    return false;
  }
}

function receivedSuffix(user) {
  for (const value of [user?.id, user?.phoneNumber]) {
    const match = /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/.exec(value || '');
    if (match) return ' O número vinculado termina em ' + match[1].slice(-4) + '.';
  }
  return ' O WhatsApp não informou um número verificável.';
}

function connect() {
  let allowed;
  show('connecting','Conectando ao WhatsApp…',pair && !auth.state.creds.account);
  const current = makeWASocket({
    auth:auth.state,logger, browser:Browsers.windows('Chrome'),
    markOnlineOnConnect:false, syncFullHistory:false, shouldSyncHistoryMessage:() => false, emitOwnEvents:false
  });
  socket = current;
  current.ev.on('creds.update',auth.saveCreds);
  current.ev.on('connection.update',async update => {
    if (current !== socket || stopped) return;
    if (update.qr && !auth.state.creds.account && pair && !['phone-code','requesting-code'].includes(status.state)) {
      show('pairing','Abra o WhatsApp Business da Amabile no celular para vincular este computador.',true);
      status.qr = update.qr;
    }
    if (update.connection === 'open') {
      show('verifying','Verificando a conta vinculada com o WhatsApp…');
      try {
        allowed = await verifiedAddresses(current,phone);
      } catch {
        if (current !== socket || stopped) return;
        socket = undefined;
        current.end();
        show('disconnected','Não foi possível verificar o número com o WhatsApp. Tente novamente.',pair);
        return;
      }
      if (current !== socket || stopped) { allowed = null; return; }
      if (!allowed) {
        socket = undefined;
        const detail = receivedSuffix(current.user);
        show('wrong-account','O número configurado da Amabile termina em ' + phone.slice(-4) + '.' + detail + ' Confira a conta aberta no celular e gere outro QR.',pair);
        await current.logout().catch(() => current.end());
        return;
      }
      retrySeconds = 1;
      show('connected','Conectado. Envie “saldo brownie tradicional” em Mensagem para você para confirmar a conexão com o cardápio.');
    }
    if (update.connection !== 'close' || stopped) return;
    socket = undefined;
    allowed = null;
    const reason = update.lastDisconnect?.error?.output?.statusCode;
    if ([DisconnectReason.loggedOut,DisconnectReason.badSession,DisconnectReason.forbidden,DisconnectReason.multideviceMismatch,DisconnectReason.connectionReplaced].includes(reason)) {
      show('disconnected','O WhatsApp encerrou a conexão (código '+reason+'). ' + (pair ? 'Gere outro QR para vincular o celular.' : 'Inicie a ponte em modo de pareamento para reconectar.'),pair);
      return;
    }
    if (pair && !auth.state.creds.account && auth.state.creds.pairingCode) {
      show('disconnected','O código de telefone expirou. Gere um novo QR para continuar.',true);
      return;
    }
    show('reconnecting','Aguardando reconexão com o WhatsApp.',pair && !auth.state.creds.account);
    reconnectTimer = setTimeout(connect,1000*retrySeconds);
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
        if (current !== socket || !allowed) return;
        await current.sendMessage(message.key.remoteJid,{text:reply});
        if (current !== socket || !allowed) return;
        status.confirmed = completed;
        show('connected','Conectado. Comandos processados nesta sessão: '+completed+'. Confira o resultado na conversa consigo mesma.');
      }).catch(() => {
        if (current === socket && allowed) status.text='Confira o saldo no painel. A última resposta não pôde ser entregue no WhatsApp.';
      });
    }
  });
}
connect();
console.log('Conexão do estoque disponível em http://127.0.0.1:4175/');

