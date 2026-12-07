import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export type Camera = { zoom: number; x: number; y: number };
type Update = Camera | ((view: Camera) => Camera);
export const fitCamera: Camera = { zoom: 1, x: .5, y: .5 };
const reducedMotion = '(prefers-reduced-motion: reduce)';

export function cameraDuration(from: Camera, to: Camera, width: number, height: number, fitting: boolean) {
  const dx = width * ((from.x - .5) * from.zoom - (to.x - .5) * to.zoom);
  const dy = height * ((from.y - .5) * from.zoom - (to.y - .5) * to.zoom);
  const scale = Math.max(width, height) * Math.abs(from.zoom - to.zoom) / 2;
  const pixels = Math.hypot(dx, dy, scale);
  return fitting ? Math.min(500, Math.max(260, pixels / 1.4)) : Math.min(320, Math.max(170, pixels / 2.4));
}

export function sampleCamera(from: Camera, to: Camera, progress: number, fitting: boolean): Camera {
  if (progress >= 1) return to;
  const eased = fitting ? progress * progress * (3 - 2 * progress) : 1 - (1 - progress) ** 3;
  const zoom = from.zoom + (to.zoom - from.zoom) * eased;
  // Interpolate the image's on-screen offset to keep the subject under the zoom anchor.
  const weight = to.zoom * eased / zoom;
  return { zoom, x: from.x + (to.x - from.x) * weight, y: from.y + (to.y - from.y) * weight };
}

const resolveUpdate = (update: Update, view: Camera) => typeof update === 'function' ? update(view) : update;

export function useCameraMotion() {
  const [camera, setCamera] = useState(fitCamera);
  const [target, setTarget] = useState(fitCamera);
  const shown = useRef(fitCamera);
  const motion = useRef<{ frame: number; target: Camera; fitting: boolean } | null>(null);

  const stop = useCallback(() => {
    if (motion.current) {
      cancelAnimationFrame(motion.current.frame);
      motion.current = null;
      setTarget(shown.current);
    }
    return shown.current;
  }, []);

  const move = useCallback((update: Update) => {
    const next = resolveUpdate(update, stop());
    shown.current = next;
    setCamera(next);
    setTarget(next);
  }, [stop]);

  const finish = useCallback(() => {
    if (motion.current) move(motion.current.target);
  }, [move]);

  useLayoutEffect(() => {
    const media = window.matchMedia(reducedMotion);
    const onChange = () => { if (media.matches) finish(); };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
      if (motion.current) cancelAnimationFrame(motion.current.frame);
      motion.current = null;
    };
  }, [finish]);

  function animate(update: Update, width: number, height: number, fitting = false) {
    const from = shown.current;
    const active = motion.current;
    const to = resolveUpdate(update, active && !active.fitting && !fitting ? active.target : from);
    if (active && active.target.x === to.x && active.target.y === to.y && active.target.zoom === to.zoom) return;
    if (!width || !height || window.matchMedia(reducedMotion).matches ||
        (from.x === to.x && from.y === to.y && from.zoom === to.zoom)) {
      move(to);
      return;
    }
    stop();
    const duration = cameraDuration(from, to, width, height, fitting);
    const start = performance.now();
    const next = { frame: requestAnimationFrame(frame), target: to, fitting };
    motion.current = next;
    setTarget(to);
    function frame(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const view = sampleCamera(from, to, progress, fitting);
      shown.current = view;
      setCamera(view);
      if (progress < 1) next.frame = requestAnimationFrame(frame);
      else motion.current = null;
    }
  }

  return { camera, target, move, animate, stop, finish };
}
