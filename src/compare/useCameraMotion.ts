import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export type Camera = { zoom: number; x: number; y: number };
type Update = Camera | ((view: Camera) => Camera);
type Motion = {
  kind: 'zoom' | 'fit' | 'wheel';
  from: Camera;
  target: Camera;
  duration: number;
  start: number;
  lastFrame: number;
  frame: number;
};
export const fitCamera: Camera = { zoom: 1, x: .5, y: .5 };
export const minZoom = .25;
export const maxZoom = 32;
const reducedMotion = '(prefers-reduced-motion: reduce)';
const maxWheelStep = Math.log(1.2);

// The normalized camera keeps both images on the same subject.
export function zoomAt(view: Camera, factor: number, dx = 0, dy = 0): Camera {
  const zoom = Math.max(minZoom, Math.min(maxZoom, view.zoom * factor));
  const offset = 1 / view.zoom - 1 / zoom;
  return { zoom, x: Math.max(0, Math.min(1, view.x + dx * offset)), y: Math.max(0, Math.min(1, view.y + dy * offset)) };
}

export function wheelZoom(from: Camera, pending: Camera | undefined, pixels: number, ctrlKey: boolean, dx: number, dy: number) {
  // Pinch gestures also arrive as Ctrl+wheel. Keep small deltas direct, but limit a mouse notch.
  const delta = -pixels * (ctrlKey ? .012 : .003);
  const factor = Math.exp(Math.max(-maxWheelStep, Math.min(maxWheelStep, delta)));
  // Accumulate notches in one direction. On reversal discard the remaining travel immediately.
  const base = pending && (pending.zoom - from.zoom) * delta > 0 ? pending.zoom : from.zoom;
  return {
    target: zoomAt(from, base / from.zoom * factor, dx, dy),
    duration: !pending && Math.abs(pixels) < 6 ? 0 : 150,
  };
}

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
  const motion = useRef<Motion | null>(null);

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

  const transition = useCallback((to: Camera, duration: number, kind: Motion['kind']) => {
    const from = shown.current;
    const active = motion.current;
    if (active && active.target.x === to.x && active.target.y === to.y && active.target.zoom === to.zoom) return;
    if (!duration || window.matchMedia(reducedMotion).matches ||
        (from.x === to.x && from.y === to.y && from.zoom === to.zoom)) {
      move(to);
      return;
    }
    // Retarget the pending frame without resetting the clock on every wheel event.
    const start = active?.lastFrame ?? performance.now();
    motion.current = {
      from, target: to, duration, kind, start, lastFrame: start,
      frame: active?.frame ?? requestAnimationFrame(frame),
    };
    setTarget(to);
    function frame(now: number) {
      const next = motion.current;
      if (!next) return;
      next.lastFrame = now;
      const progress = Math.min(1, Math.max(0, (now - next.start) / next.duration));
      const view = sampleCamera(next.from, next.target, progress, next.kind === 'fit');
      shown.current = view;
      setCamera(view);
      if (progress < 1) next.frame = requestAnimationFrame(frame);
      else motion.current = null;
    }
  }, [move]);

  const zoomByWheel = useCallback((pixels: number, ctrlKey: boolean, dx: number, dy: number) => {
    const active = motion.current;
    const pending = active?.kind === 'wheel' ? active.target : undefined;
    const { target, duration } = wheelZoom(shown.current, pending, pixels, ctrlKey, dx, dy);
    transition(target, duration, 'wheel');
  }, [transition]);

  function animate(update: Update, width: number, height: number, fitting = false) {
    const from = shown.current;
    const active = motion.current;
    const to = resolveUpdate(update, active && active.kind !== 'fit' && !fitting ? active.target : from);
    const duration = width && height ? cameraDuration(from, to, width, height, fitting) : 0;
    transition(to, duration, fitting ? 'fit' : 'zoom');
  }

  return { camera, target, move, animate, zoomByWheel, stop, finish };
}
