/** Video behaviour: attract clips play on hover (mouse) or in view (touch); never under reduced motion. */
import { el } from './dom.js';

export function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function finePointer(): boolean {
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

let observer: IntersectionObserver | null = null;

function inViewObserver(): IntersectionObserver {
  observer ??= new IntersectionObserver(
    (records) => {
      for (const record of records) {
        const video = record.target as HTMLVideoElement;
        if (record.isIntersecting && record.intersectionRatio >= 0.6)
          void video.play().catch(() => {});
        else video.pause();
      }
    },
    { threshold: [0, 0.6, 1] },
  );
  return observer;
}

/** A muted looping clip over a poster. `mode` picks when it plays. */
export function previewVideo(
  src: string,
  poster: string | null,
  mode: 'hover' | 'inview',
): HTMLVideoElement {
  const video = el('video', {
    muted: '',
    loop: '',
    playsinline: '',
    preload: 'none',
    'aria-hidden': 'true',
    tabindex: '-1',
    class: 'preview-video',
  });
  video.muted = true;
  if (poster) video.poster = poster;
  video.src = src;
  if (reducedMotion()) return video;
  if (mode === 'inview' || !finePointer()) {
    inViewObserver().observe(video);
  } else {
    const host = (): Element => video.closest('[data-hover-host]') ?? video;
    queueMicrotask(() => {
      const target = host();
      const start = (): void => void video.play().catch(() => {});
      const stop = (): void => {
        video.pause();
        video.currentTime = 0;
      };
      target.addEventListener('pointerenter', start);
      target.addEventListener('pointerleave', stop);
      target.addEventListener('focusin', start);
      target.addEventListener('focusout', stop);
    });
  }
  return video;
}
