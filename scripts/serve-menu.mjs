/** Exercise the hosted Worker locally with an isolated in-memory SQLite database.
 * The synthetic admin identity applies only to loopback requests on this port.
 */
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readdir, readFile } from 'node:fs/promises';
import worker from '../dist/server/index.js';

const sql = new DatabaseSync(':memory:');
const migrations = new URL('../drizzle/', import.meta.url);
for (const name of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
  sql.exec(await readFile(new URL(name, migrations), 'utf8'));
}

function prepare(statement, args = []) {
  const compiled = sql.prepare(statement);
  return {
    bind(...values) { return prepare(statement, values); },
    first() { return compiled.get(...args); },
    all() { return {results:compiled.all(...args)}; }
  };
}
const DB = {
  prepare,
  batch(statements) {
    sql.exec('BEGIN');
    try {
      const results = statements.map(statement => statement.all());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  }
};

const origin = 'http://127.0.0.1:4173';
http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== '127.0.0.1:4173') { res.writeHead(403).end(); return; }
    const url = new URL(req.url, origin);
    if (url.origin !== origin) { res.writeHead(403).end(); return; }
    const headers = new Headers();
    for (const field of ['content-type', 'origin', 'content-length']) {
      if (req.headers[field]) headers.set(field, req.headers[field]);
    }
    headers.set('oai-authenticated-user-id', 'preview');
    const parts = [];
    let size = 0;
    for await (const bytes of req) {
      size += bytes.length;
      if (size > 4096) { res.writeHead(413).end(); return; }
      parts.push(bytes);
    }
    const request = new Request(url, {method:req.method, headers, body:parts.length ? Buffer.concat(parts) : undefined});
    const response = await worker.fetch(request, {DB, STOCK_ADMIN_ID:'preview'});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end('Erro na prévia local.');
  }
}).listen(4173, '127.0.0.1', () => console.log('Local: ' + origin));
