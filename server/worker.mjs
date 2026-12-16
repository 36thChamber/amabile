import { adminAccessStatus, handleInventory } from './inventory.mjs';
import publicFiles from 'amabile:public-files';

/** Serve only the reviewed menu assets. The stock routes stay on the same origin. */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleInventory(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {status:405, headers:{Allow:'GET, HEAD'}});
    }
    const adminPath = url.pathname === '/estoque' || url.pathname.startsWith('/estoque/');
    if (adminPath) {
      const status = adminAccessStatus(request, env);
      const page = ['/estoque', '/estoque/', '/estoque/index.html'].includes(url.pathname);
      if (status === 401 && page) {
        // Sites owns sign-in and returns to this fixed same-origin page.
        return new Response(null, {status:302, headers:{
          location:'/signin-with-chatgpt?return_to=%2Festoque%2F', 'Cache-Control':'no-store'
        }});
      }
      if (status !== 200) {
        const body = request.method === 'HEAD' ? null : 'Acesso restrito à administração da Amabile.';
        return new Response(body, {status, headers:{'Cache-Control':'no-store'}});
      }
      if (url.pathname === '/estoque') {
        return new Response(null, {status:308, headers:{location:'/estoque/', 'Cache-Control':'no-store'}});
      }
    }
    const name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    if (!Object.hasOwn(publicFiles, name)) return new Response('Página não encontrada.', {status:404});
    const {content, type, binary} = publicFiles[name];
    // A bundle-local allowlist keeps migrations and server source off public URLs.
    const body = request.method === 'HEAD' ? null : binary ? Uint8Array.from(atob(content), c => c.charCodeAt(0)) : content;
    return new Response(body, {headers:{
      'Content-Type':type, 'Cache-Control':adminPath ? 'no-store' : 'no-cache', 'X-Content-Type-Options':'nosniff'
    }});
  }
};
