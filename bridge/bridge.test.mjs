import test from 'node:test';
import assert from 'node:assert/strict';
import {commandEndpoint,ownAddresses,readCommand,submitCommand,verifiedAddresses} from './commands.mjs';

const number='12025550100';
const signedIn={id:number+':3@s.whatsapp.net',lid:'42991:7@lid'};
const me=ownAddresses(signedIn,number);
const self={key:{fromMe:true,id:'ABC123',remoteJid:'42991@lid',remoteJidAlt:number+'@s.whatsapp.net'},messageTimestamp:1000,message:{conversation:'saldo brownie tradicional'}};
test('alternate account numbers require a positive WhatsApp directory match', async () => {
  const configured = '5511998760000';
  const canonical = '551198760000@s.whatsapp.net';
  const socket = {
    user:{id:canonical, lid:'42991@lid'},
    async onWhatsApp(input) {
      assert.equal(input, configured);
      return [{jid:canonical, exists:true}];
    }
  };
  assert.deepEqual(await verifiedAddresses(socket, configured), new Set([canonical, '42991@lid']));
  // Seeing the two legacy formats is insufficient when WhatsApp resolves them differently.
  assert.equal(await verifiedAddresses({...socket,onWhatsApp:async () => [{jid:configured+'@s.whatsapp.net',exists:true}]}, configured), null);
  assert.equal(await verifiedAddresses({...socket,onWhatsApp:async () => []}, configured), null);
  await assert.rejects(verifiedAddresses({...socket,onWhatsApp:async () => undefined}, configured));
  const lidSocket = {...socket, user:{id:'42991@lid'},
    signalRepository:{lidMapping:{getLIDForPN:async jid => jid === canonical ? '42991@lid' : null}}};
  assert.deepEqual(await verifiedAddresses(lidSocket, configured), new Set([canonical,'42991@lid']));
  assert.equal(await verifiedAddresses({...lidSocket,user:{id:'99999@lid'}}, configured), null);
});
test('only the authenticated business account and an exact private self-chat can reach the site',() => {
  assert.equal(ownAddresses({id:'12025550200@s.whatsapp.net'},number),null);
  assert.equal(readCommand(self,me,990,1000).command,'saldo brownie tradicional');
  for (const changes of [{remoteJid:'123@g.us'}, {remoteJid:'12025550200@s.whatsapp.net'},
      {remoteJid:'123@broadcast'}, {remoteJid:'123@lid'}, {remoteJidAlt:'12@s.whatsapp.net'},
      {fromMe:false}, {participant:'12@s.whatsapp.net'}]) {
    assert.equal(readCommand({...self,key:{...self.key,...changes}},me,990,1000),undefined);
  }
});
test('commands after reconnection have stable IDs independent of PN/LID addressing',() => {
  const fromPhone = {...self,key:{...self.key,remoteJid:signedIn.id,remoteJidAlt:signedIn.lid}};
  assert.deepEqual(readCommand(self,me,990,1000),readCommand(fromPhone,me,990,1000));
  assert.equal(readCommand({...self,messageTimestamp:989},me,995,1000),undefined);
  assert.equal(readCommand({...self,messageTimestamp:600},me,500,1000),undefined);
  assert.equal(readCommand({...self,message:{conversation:'Amabile • saldo atualizado'}},me,990,1000),undefined);
});
test('credentials go to the configured site without following redirects; server confirms quantity', async () => {
  const origin='https://cardapio-exemplo.cliente.chatgpt.site';
  for (const bad of ['http://cardapio.chatgpt.site','https://evil.example','https://abc.chatgpt.site@evil.example','https://abc.chatgpt.site/?redirect=evil','https://abc.chatgpt.site:8443']) {
    assert.throws(() => commandEndpoint(bad));
  }
  const config={endpoint:commandEndpoint(origin),key:'test-key',sitesToken:'test-site'};
  const data=readCommand(self,me,990,1000);
  let tries=0;
  const message=await submitCommand(data,config, async (url,options) => {
    assert.equal(url.href,origin+'/api/stock/command');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer test-key');
    assert.equal(options.headers['OAI-Sites-Authorization'],'Bearer test-site');
    assert.equal(JSON.parse(options.body).id,data.id);
    if (++tries === 1) throw new Error('simulated interruption');
    return Response.json({message:'Sem contagem.'});
  });
  assert.equal(tries,2); assert.equal(message,'Sem contagem.');
});

