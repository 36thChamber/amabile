/** Protect the reviewed photo selection and its deployable copies.
 * Build first: these checks cover missing assets and privacy leaks in the actual
 * distribution, rather than the carousel's presentation or CSS implementation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { products } from '../cardapio/catalog.mjs';
import { approvedPhotoFiles, menuPhotoFiles, galleryPhotos } from '../cardapio/gallery.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceImages = path.join(root, 'assets', 'images');
const deployedImages = path.join(root, 'dist', 'assets', 'images');
const excludedFiles = ['album-001.jpg', 'album-038.jpg', 'album-068.jpg', 'album-123.jpg'];

test('the reviewed album is partitioned between menu photos and the remaining gallery', () => {
  const approved = new Set(approvedPhotoFiles);
  const selected = new Set(Object.values(menuPhotoFiles));
  const gallery = new Set(galleryPhotos.map(photo => photo.file));
  assert.equal(approved.size, 122, 'Only the 122 reviewed photos may be published.');
  assert.equal(approvedPhotoFiles.length, approved.size, 'Approved files must be unique.');
  assert.equal(selected.size, 6, 'The cover reuses one of the six menu photos.');
  assert.equal(gallery.size, 116, 'The remaining reviewed photos belong to the gallery.');
  assert.equal(galleryPhotos.length, gallery.size, 'The gallery must not repeat photos.');
  for (const file of selected) assert.equal(gallery.has(file), false, `Menu photo repeated in gallery: ${file}`);
  assert.deepEqual(new Set([...selected, ...gallery]), approved);
  for (const file of approved) assert.match(file, /^album-\d{3}\.jpg$/, 'Public filenames must be local, neutral basenames.');
  for (const file of excludedFiles) assert.equal(approved.has(file), false, `Excluded photo approved: ${file}`);
});

test('all menu, cover and gallery images exist in the source and deployable build', async () => {
  const referenced = new Set([
    ...products.map(product => product.image).filter(Boolean),
    ...Object.values(menuPhotoFiles),
    ...galleryPhotos.map(photo => photo.file)
  ]);
  // Include static assets such as the logo and cover, not just dynamic products.
  const html = await readFile(path.join(root, 'cardapio', 'index.html'), 'utf8');
  for (const match of html.matchAll(/\.\.\/assets\/images\/([^"'\s<>]+)/g)) referenced.add(match[1]);
  await Promise.all([...referenced].flatMap(file => [sourceImages, deployedImages].map(async directory => {
    assert.equal(path.basename(file), file, `An image reference leaves its public directory: ${file}`);
    await assert.doesNotReject(access(path.join(directory, file)), `Missing image: ${path.basename(directory)}/${file}`);
  })));
});

test('the four rejected photos are absent from both public assets and the distribution', async () => {
  await Promise.all(excludedFiles.flatMap(file => [sourceImages, deployedImages].map(async directory => {
    await assert.rejects(access(path.join(directory, file)), { code: 'ENOENT' }, `Rejected photo published: ${file}`);
  })));
});

/** JPEG APP1 carries EXIF/XMP and APP13 carries IPTC/Photoshop metadata.
 * Stop at the compressed scan: image pixels are not metadata segments.
 */
function assertStrippedJpeg(bytes, file) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8, `Not a JPEG: ${file}`);
  let position = 2;
  while (position < bytes.length) {
    assert.equal(bytes[position], 0xff, `Invalid JPEG header: ${file}`);
    while (bytes[position] === 0xff) position++;
    const marker = bytes[position++];
    if (marker === 0xda || marker === 0xd9) return;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    assert.notEqual(marker, 0xe1, `EXIF or XMP metadata remains in ${file}`);
    assert.notEqual(marker, 0xed, `IPTC metadata remains in ${file}`);
    assert.ok(position + 2 <= bytes.length, `Truncated JPEG segment: ${file}`);
    const length = bytes.readUInt16BE(position);
    assert.ok(length >= 2 && position + length <= bytes.length, `Invalid JPEG segment length: ${file}`);
    position += length;
  }
  assert.fail(`JPEG has no image scan: ${file}`);
}

test('published album JPEGs have no EXIF, XMP or IPTC metadata segments', async () => {
  await Promise.all(approvedPhotoFiles.map(async file => {
    const bytes = await readFile(path.join(deployedImages, file));
    assertStrippedJpeg(bytes, file);
  }));
});
