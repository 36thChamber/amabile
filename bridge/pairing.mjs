import http from 'node:http';
import QRCode from 'qrcode';

const escapeHtml = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Keep phone-linking material off Git, logs, the public site and the LAN. A
// fixed loopback port doubles as a single-instance lock for the local session.
export async function startStatusPage(status, actions, port = 4175) {
  const server = http.createServer(async (req,res) => {
    const authority = '127.0.0.1:' + server.address().port;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    if (req.headers.host !== authority || req.headers['sec-fetch-site'] === 'cross-site') {
      res.writeHead(403).end(); return;
    }
    if (req.method === 'POST' && ['/retry', '/phone-code'].includes(req.url)) {
      if (req.headers.origin !== 'http://' + authority) {res.writeHead(403).end(); return;}
      const retry = req.url === '/retry';
      const permitted = retry ? status.canRetry : status.state === 'pairing' && status.qr;
      if (!permitted) {res.writeHead(409).end('A etapa de pareamento mudou. Atualize a página.'); return;}
      try {
        await (retry ? actions.retry() : actions.phoneCode());
      } catch {res.writeHead(503).end('Não foi possível atualizar o pareamento.'); return;}
      res.writeHead(303,{Location:'/'}).end(); return;
    }
    if (req.method !== 'GET' || !['/','/status'].includes(req.url)) {res.writeHead(404).end(); return;}
    const view = {...status};
    if (req.url === '/status') {
      // Local health checks never return a QR, pairing code, or WhatsApp text.
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({state:view.state,qrReady:!!view.qr,codeReady:!!view.code,confirmed:view.confirmed || 0}));
      return;
    }
    let panel = '';
    if (view.code && /^[A-Z\d]{8}$/i.test(view.code)) {
      panel += '<p>Em <b>Aparelhos conectados</b>, toque em <b>Conectar um aparelho</b> e escolha a opção de conectar com número de telefone. Digite o código exibido abaixo.</p><strong>'+view.code.slice(0,4)+'–'+view.code.slice(4)+'</strong>';
    }
    if (view.qr) {
      try {
        const png = await QRCode.toDataURL(view.qr, {width:260, margin:3});
        panel += '<p>Em <b>Aparelhos conectados → Conectar um aparelho</b>, leia o QR com a câmera do celular.</p><img alt="Código QR de vinculação" width="260" height="260" src="'+png+'">';
      } catch { /* A pairing code can still be used if rendering fails. */ }
    }
    if (view.canRetry) {
      panel += '<form method="post" action="/retry"><button type="submit">Gerar novo QR</button></form>';
    }
    if (view.state === 'pairing' && view.qr) {
      panel += '<form method="post" action="/phone-code"><button type="submit">Conectar com código de telefone</button></form>';
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="5"><title>Conectar estoque da Amabile</title><style>body{font:17px/1.5 system-ui;max-width:490px;margin:8vh auto;padding:0 24px;color:#321d20;background:#fff9f8}h1{font:32px Georgia;color:#86212e}strong{display:block;font:32px monospace;letter-spacing:.12em}img{max-width:100%;height:auto}button{font:inherit;color:#86212e;background:white;border:1px solid #86212e;border-radius:8px;padding:.5em 1em;margin-top:.7em;cursor:pointer}</style><main><h1>Estoque da Amabile</h1><p>'+escapeHtml(view.text)+'</p>'+panel+'</main></html>');
  });
  await new Promise((resolve,reject) => {server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return server;
}

