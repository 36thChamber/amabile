/** Curated photos supplied by Amabile, reviewed before website publication.
 * These numbers identify metadata-free local JPEGs, never shared-album URLs.
 * Omit interface captures, a personal-context image, an outdated promotion and
 * a private conversation. All other unique photos go to the menu or gallery.
 */
export const menuPhotoFiles = {
  traditional: 'album-086.jpg',
  chocolate: 'album-126.jpg',
  caju: 'album-079.jpg',
  pistache: 'album-033.jpg',
  redVelvet: 'album-111.jpg',
  nutella: 'album-081.jpg',
  hero: 'album-126.jpg'
};
const excluded = new Set([1, 38, 68, 123]);
const selected = new Set(Object.values(menuPhotoFiles));
export const approvedPhotoFiles = Array.from({length:126},(_,i)=>i+1)
  .filter(index=>!excluded.has(index))
  .map(index=>`album-${String(index).padStart(3,'0')}.jpg`);

// Keep captions descriptive: a photograph alone cannot verify a recipe,
// ingredient brand, portion weight, or current stock availability.
function captionFor(index) {
  if (index<=9 || [19,20,50,60,61,62,80].includes(index)) return 'Carinho em cada etapa do preparo';
  if ([44,52,54,58,59,64,65,66,67,69,70,72,92,96,97,98,122].includes(index)) return 'Doces que também são um presente';
  if ([32,34,35,36,37,55].includes(index)) return 'Chocolate e o toque especial do pistache';
  if ([45,51,71].includes(index)) return 'Texturas e sabores da nossa produção';
  if ([74,75,76,77,107,108,109,110,112,121].includes(index)) return 'O charme do nosso red velvet';
  if ([81,99,100,101,102,103,104,105,106].includes(index)) return 'Uma pequena dose de doçura';
  if ([124,125].includes(index)) return 'Cor e chocolate para celebrar';
  if (index===78) return 'Um doce carinho em momentos especiais';
  return 'Brownies artesanais, feitos com carinho';
}
// Lead with finished sweets and gift boxes, then show the remaining production
// photos. Every approved photo not selected for the menu still appears once.
const highlights = [78,125,37,77,67,87,94,54,92,122,55,35];
const galleryOrder = [...highlights, ...Array.from({length:126},(_,i)=>i+1).filter(index=>!highlights.includes(index))];
export const galleryPhotos = galleryOrder.map(index=>`album-${String(index).padStart(3,'0')}.jpg`)
  .filter(file=>approvedPhotoFiles.includes(file)&&!selected.has(file)).map(file=>{
  const index=Number(file.match(/\d+/)[0]);
  const caption=captionFor(index);
  return {file,caption,alt:`${caption} — produção Amabile`};
});
