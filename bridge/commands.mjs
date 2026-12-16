import {createHash} from 'node:crypto';

const MAX_AGE = 5 * 60;
const COMMAND_PREFIX = /^(estoque|produzi|vendi|saldo)\s+/iu;

// Accept only personal PN or LID addresses, preserving their namespace even
// when two identifiers happen to contain the same digits.
function directAddress(jid) {
  const match = /^(\d+)(?::\d+)?@(s\.whatsapp\.net|lid)$/.exec(jid ?? '');
  return match ? match[1] + '@' + match[2] : null;
}

export function ownAddresses(user, phone) {
  const ids = [user?.id, user?.phoneNumber, user?.lid].map(directAddress).filter(Boolean);
  const expected = phone + '@s.whatsapp.net';
  if (!ids.includes(expected) || ids.some(id => id.endsWith('@s.whatsapp.net') && id !== expected)) return null;
  return new Set(ids);
}

/** The login exposes WhatsApp's account address, which may differ from the
 * dialable number. Resolve the configured number with WhatsApp itself before
 * allowing an alternate address. Matching a suffix alone cannot prove identity.
 */
export async function verifiedAddresses(socket, phone) {
  const exact = ownAddresses(socket.user, phone);
  if (exact) return exact;
  const matches = await socket.onWhatsApp(phone);
  if (!Array.isArray(matches)) throw new Error('O WhatsApp não confirmou o número.');
  if (matches.length !== 1 || matches[0].exists !== true) return null;
  const canonical = directAddress(matches[0].jid);
  if (!canonical?.endsWith('@s.whatsapp.net')) return null;

  const canonicalPhone = canonical.split('@')[0];
  const addresses = ownAddresses(socket.user, canonicalPhone);
  if (addresses) return addresses;

  // Some business accounts advertise only a LID. Validate that association
  // via the authenticated socket before using it as the self-chat destination.
  const identities = [socket.user?.id, socket.user?.lid, socket.user?.phoneNumber]
    .map(directAddress).filter(Boolean);
  if (!identities.length || identities.some(jid => !jid.endsWith('@lid'))) return null;
  const mapped = directAddress(await socket.signalRepository.lidMapping.getLIDForPN(canonical));
  if (!mapped || identities.some(jid => jid !== mapped)) return null;
  return new Set([canonical, mapped]);
}

export function readCommand(message, addresses, startSeconds, nowSeconds) {
  if (!addresses || message.key?.fromMe !== true || !message.key.id || message.key.participant) return;
  const destination = directAddress(message.key.remoteJid);
  if (!addresses.has(destination)) return;
  if (message.key.remoteJidAlt && !addresses.has(directAddress(message.key.remoteJidAlt))) return;
  const sent = Number(message.messageTimestamp);
  if (!Number.isFinite(sent) || sent < Math.max(startSeconds - 2, nowSeconds - MAX_AGE) || sent > nowSeconds + 60) return;
  // A reply from this bridge starts with "Amabile •", so it can never become a command.
  const content = message.message?.conversation ?? message.message?.extendedTextMessage?.text;
  if (typeof content !== 'string') return;
  const command = content.trim();
  if (!COMMAND_PREFIX.test(command) || command.length > 240 || /[\r\n]/.test(command)) return;
  const digest = createHash('sha256').update('amabile:stock:' + message.key.id).digest('hex');
  const id = [digest.slice(0,8), digest.slice(8,12), '8'+digest.slice(13,16), 'a'+digest.slice(17,20), digest.slice(20,32)].join('-');
  return {id,command};
}

export function commandEndpoint(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.chatgpt.site') || url.username || url.password ||
      url.port || url.search || url.hash || url.pathname !== '/') throw new Error('Informe a origem HTTPS do cardápio em AMABILE_SITE_URL.');
  return new URL('/api/stock/command', url);
}

// On an ambiguous network failure the server may have applied the mutation.
// Reuse its ID on retries and never tell the operator to repeat a sale blindly.
export async function submitCommand(data, config, fetcher = fetch) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetcher(config.endpoint, {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
        headers:{'Content-Type':'application/json', 'Authorization':'Bearer '+config.key,
          'OAI-Sites-Authorization':'Bearer '+config.sitesToken},
        body:JSON.stringify(data)
      });
      if (response.status >= 500 || response.status === 429) throw new Error('temporarily unavailable');
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('invalid response');
      const body = await response.json();
      if (response.ok && typeof body.message === 'string') return body.message;
      if (response.ok) throw new Error('invalid confirmation');
      return typeof body.error === 'string' ? body.error : 'O site recusou o comando. Consulte o painel.';
    } catch {
      if (attempt < 2) await new Promise(done => setTimeout(done, 500 * (attempt + 1)));
    }
  }
  return 'Sem confirmação do site. Confira o saldo no painel antes de repetir o comando.';
}

