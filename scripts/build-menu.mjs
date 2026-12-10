/** Package the standalone menu without modifying its editable source files.
 * Only assets referenced by the menu are copied, preserving the brand's photos.
 * Existing output is overwritten file by file; no recursive deletion is needed.
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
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
for (const name of ['index.html', 'menu.css', 'menu.js', 'catalog.mjs']) {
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
console.log(`Cardápio preparado em dist/: 4 arquivos e ${images.size} imagens.`);
