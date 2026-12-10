/** Package the standalone menu without modifying its editable source files.
 * Only assets referenced by the menu are copied, preserving the brand's photos.
 * The generated output is pruned file by file, so removed features and unused
 * photos cannot remain in a deployment. Source assets are never deleted.
 */
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { products } from '../cardapio/catalog.mjs';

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
console.log(`Cardápio preparado em dist/: ${files.length} arquivos e ${images.size} imagens.`);
