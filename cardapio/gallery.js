/** The owner's remaining photos form a manual, touch-friendly carousel.
 * Files and captions come from the curated manifest, never a remote album URL.
 * Native scrolling/dialog behavior keeps swipe, keyboard and focus accessible;
 * no autoplay or timer changes the visitor's chosen photo.
 */
import { galleryPhotos } from './gallery.mjs';

const section = document.querySelector('#galeria');
// Accept local image basenames only, so a future manifest cannot embed tracking URLs.
const photos = galleryPhotos.filter(photo => photo && typeof photo.file === 'string' && /^[a-z0-9][a-z0-9._-]*\.(?:jpe?g|webp)$/i.test(photo.file));

if (section && photos.length) {
  const track = document.querySelector('#gallery-track');
  const range = document.querySelector('#gallery-range');
  const previous = document.querySelector('#gallery-previous');
  const next = document.querySelector('#gallery-next');
  const announcement = document.querySelector('#gallery-announcement');
  const dialog = document.querySelector('#gallery-dialog');
  const dialogImage = document.querySelector('#gallery-dialog-image');
  const dialogCaption = document.querySelector('#gallery-dialog-caption');
  const dialogRange = document.querySelector('#gallery-dialog-range');
  const dialogPrevious = document.querySelector('#gallery-dialog-previous');
  const dialogNext = document.querySelector('#gallery-dialog-next');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let dialogIndex = 0, dialogOpener = null, settleTimer, announceMovement = false;

  const imagePath = photo => `../assets/images/${photo.file}`;
  const captionFor = photo => photo.caption || photo.alt || 'Produção artesanal Amabile';
  const slides = photos.map((photo, index) => {
    const slide = document.createElement('li');
    slide.className = 'gallery-slide';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-photo';
    button.setAttribute('aria-label', `Ampliar foto ${index + 1} de ${photos.length}: ${captionFor(photo)}`);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'gallery-dialog');
    const figure = document.createElement('figure');
    const image = document.createElement('img');
    image.src = imagePath(photo);
    image.alt = photo.alt || captionFor(photo);
    image.width = 600;
    image.height = 750;
    image.loading = 'lazy';
    image.decoding = 'async';
    const caption = document.createElement('figcaption');
    caption.textContent = captionFor(photo);
    figure.append(image, caption);
    button.append(figure);
    slide.append(button);
    track.append(slide);
    button.addEventListener('click', () => openPhoto(index, button));
    return slide;
  });
  section.hidden = false;

  function currentRange() {
    const bounds = track.getBoundingClientRect();
    const intersections = slides.map((slide, index) => {
      const rect = slide.getBoundingClientRect();
      return { index, fraction: Math.max(0, Math.min(rect.right, bounds.right) - Math.max(rect.left, bounds.left)) / rect.width };
    });
    const visible = intersections.filter(item => item.fraction >= .6);
    // During a swipe/smooth transition, two partial cards may both be below 60%.
    // Use the most visible card then, rather than jumping back to the first photo.
    const first = visible[0]?.index ?? intersections.reduce((best, item) => item.fraction > best.fraction ? item : best).index;
    return { first, last: visible.at(-1)?.index ?? first };
  }

  function updateControls(announce = false) {
    const { first, last } = currentRange();
    const text = first === last ? `Foto ${first + 1} de ${photos.length}` : `Fotos ${first + 1} a ${last + 1} de ${photos.length}`;
    range.textContent = text;
    previous.disabled = track.scrollLeft <= 2;
    next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
    if (announce) announcement.textContent = text;
  }

  function scrollToPhoto(index) {
    const target = slides[Math.max(0, Math.min(photos.length - 1, index))];
    const targetLeft = track.scrollLeft + target.getBoundingClientRect().left - track.getBoundingClientRect().left;
    announceMovement = true;
    track.scrollTo({ left: targetLeft, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    updateControls(reducedMotion.matches);
  }

  function movePage(direction) {
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const cardWidth = slides[0].getBoundingClientRect().width;
    const perPage = Math.max(1, Math.floor((track.clientWidth + gap + 1) / (cardWidth + gap)));
    scrollToPhoto(currentRange().first + direction * perPage);
  }

  previous.addEventListener('click', () => movePage(-1));
  next.addEventListener('click', () => movePage(1));
  track.addEventListener('keydown', event => {
    if (event.target !== track) return;
    const actions = { ArrowLeft: () => movePage(-1), ArrowRight: () => movePage(1), Home: () => scrollToPhoto(0), End: () => scrollToPhoto(photos.length - 1) };
    if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
  });
  track.addEventListener('pointerdown', () => { announceMovement = true; }, { passive: true });
  track.addEventListener('scroll', () => {
    updateControls();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { updateControls(announceMovement); announceMovement = false; }, 160);
  }, { passive: true });
  new ResizeObserver(() => updateControls()).observe(track);

  function showPhoto(index) {
    dialogIndex = Math.max(0, Math.min(photos.length - 1, index));
    const photo = photos[dialogIndex];
    dialogImage.src = imagePath(photo);
    dialogImage.alt = photo.alt || captionFor(photo);
    dialogCaption.textContent = captionFor(photo);
    dialogRange.textContent = `${dialogIndex + 1} de ${photos.length}`;
    dialogPrevious.disabled = dialogIndex === 0;
    dialogNext.disabled = dialogIndex === photos.length - 1;
  }

  function openPhoto(index, opener) {
    dialogOpener = opener;
    showPhoto(index);
    document.body.classList.add('gallery-open');
    dialog.showModal();
  }
  document.querySelector('#gallery-dialog-close').addEventListener('click', () => dialog.close());
  dialogPrevious.addEventListener('click', () => showPhoto(dialogIndex - 1));
  dialogNext.addEventListener('click', () => showPhoto(dialogIndex + 1));
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      showPhoto(dialogIndex + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.body.classList.remove('gallery-open');
    dialogOpener?.focus({ preventScroll: true });
  });
  updateControls();
}
