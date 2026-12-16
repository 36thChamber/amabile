import assert from 'node:assert/strict';
import test from 'node:test';
import { startStatusPage } from './pairing.mjs';

test('a refused account can get a new challenge only from the local pairing page', async t => {
  const status = {state:'wrong-account', text:'Confira a conta.', canRetry:true};
  let attempts = 0;
  const server = await startStatusPage(status, {
    retry() {
      attempts++;
      Object.assign(status, {state:'pairing', text:'Leia o QR', qr:'test-challenge'});
      return true;
    }
  }, 0);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(origin);
  assert.match(await page.text(), /Gerar novo QR/);
  assert.match(page.headers.get('content-security-policy'), /form-action 'self'/);
  const retryFrom = originHeader => fetch(origin + '/retry', {
    method:'POST', redirect:'manual', headers:originHeader ? {Origin:originHeader} : {}
  });
  assert.equal((await retryFrom('https://example.org')).status,403);
  assert.equal((await retryFrom()).status,403);
  assert.equal((await fetch(origin + '/retry')).status,404);
  assert.equal(attempts,0);
  const retried = await retryFrom(origin);
  assert.equal(retried.status,303);
  assert.equal(retried.headers.get('location'),'/');
  assert.equal(attempts,1);
  const health = await (await fetch(origin + '/status')).json();
  assert.equal(health.qrReady,true);
  assert.equal(health.codeReady,false);
  assert.ok(!JSON.stringify(health).includes('test-challenge'));
  Object.assign(status,{state:'connected',canRetry:false,qr:null});
  assert.equal((await retryFrom(origin)).status,409);
  assert.equal(attempts,1);
  assert.doesNotMatch(await (await fetch(origin)).text(), /Gerar novo QR/);
});
