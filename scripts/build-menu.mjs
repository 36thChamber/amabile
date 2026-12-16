/** Package the standalone menu without modifying its editable source files.
 * Only assets referenced by the menu are copied, preserving the brand's photos.
 * The generated output is pruned file by file, so removed features and unused
 * photos cannot remain in a deployment. Source assets are never deleted.
 */
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { products } from '../cardapio/catalog.mjs';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'cardapio');
const output = path.join(root, 'dist');
const html = await readFile(path.join(source, 'index.html'), 'utf8');
const images = new Set(products.map(product => product.image).filter(Boolean));
for (const match of html.matchAll(/\.\.\/assets\/images\/([^"'\s<>]+)/g)) images.add(match[1]);

await mkdir(path.join(output, 'assets', 'images'), { recursive: true });
const files = ['index.html', 'menu.css', 'menu.js', 'catalog.mjs', 'photos.mjs'];
// Only immediate generated files are removed; no recursive or source deletion.
for (const entry of await readdir(output, {withFileTypes:true})) {
  if (entry.isFile() && !files.includes(entry.name)) await unlink(path.join(output, entry.name));
}
for (const entry of await readdir(path.join(output, 'assets', 'images'), {withFileTypes:true})) {
  if (entry.isFile() && !images.has(entry.name)) await unlink(path.join(output, 'assets', 'images', entry.name));
}
for (const name of files) {
  const original = await readFile(path.join(source, name), 'utf8');
  // The repository serves /cardapio/; the hosted menu serves the same files at /.
  const content = ['index.html', 'menu.js'].includes(name)
    ? original.replaceAll('../assets/', 'assets/')
    : original;
  await writeFile(path.join(output, name), content, 'utf8');
}
for (const image of images) {
  if (image !== path.basename(image) || image.includes('\\')) {
    throw new Error(`Invalid menu image filename: ${image}`);
  }
  await copyFile(path.join(root, 'assets', 'images', image), path.join(output, 'assets', 'images', image));
}
// Sites runs a single Worker module. Keep raw client files available for the
// photo checks and bundle the same bytes for serving via the hosted Worker.
const adminFiles = ['estoque/index.html', 'estoque/admin.css', 'estoque/admin.js'];
await mkdir(path.join(output, 'estoque'), {recursive:true});
for (const name of adminFiles) await copyFile(path.join(source, name), path.join(output, name));
const publicFiles = {};
const types = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css'};
for (const name of [...files, ...adminFiles]) {
  publicFiles['/' + name] = {content:await readFile(path.join(output, name), 'utf8'), type:types[path.extname(name)] + '; charset=utf-8'};
}
for (const name of images) {
  publicFiles['/assets/images/' + name] = {
    content:await readFile(path.join(output, 'assets/images', name), 'base64'),
    type:name.endsWith('.png') ? 'image/png' : 'image/jpeg',
    binary:true
  };
}
await mkdir(path.join(output, '.openai'), {recursive:true});
await copyFile(path.join(root,'.openai/hosting.json'), path.join(output,'.openai/hosting.json'));
await build({
  entryPoints:[path.join(root, 'server/worker.mjs')],
  outfile:path.join(output, 'server/index.js'),
  bundle:true, format:'esm', target:'es2022',
  plugins:[{
    name:'menu-assets',
    setup(plugin) {
      plugin.onResolve({filter:/^amabile:public-files$/}, () => ({path:'menu', namespace:'assets'}));
      plugin.onLoad({filter:/^menu$/, namespace:'assets'}, () => ({contents:JSON.stringify(publicFiles), loader:'json'}));
    }
  }]
});
console.log(`Cardápio e estoque preparados em dist/ com ${images.size} imagens.`);
