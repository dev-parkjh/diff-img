import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight, Maximize, Minus, Pause, Play, Plus } from 'lucide-react';
import { detailWipe, splitAt } from './detailWipe';
import { fitCamera, maxZoom, minZoom, useCameraMotion, zoomAt, type Camera } from './useCameraMotion';
import './comparison.css';

export interface ComparisonPhoto {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
}

type Props = { before: ComparisonPhoto; after: ComparisonPhoto };
const modes = [
  { id: 'pair', label: '좌/우', hint: '두 사진을 나란히 비교' },
  { id: 'detail', label: '상세', hint: '경계선을 움직여 겹쳐 보기' },
  { id: 'gif', label: 'GIF', hint: '두 사진을 번갈아 재생' },
] as const;
type Mode = typeof modes[number]['id'];

const zoomPresets = [minZoom, ...Array.from({ length: 10 }, (_, i) => (i + 1) / 2)];
const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));

function frameFor(photo: ComparisonPhoto, width: number, height: number, camera: Camera) {
  const fit = Math.min(width * .91 / photo.width, height * .91 / photo.height);
  const w = photo.width * fit * camera.zoom;
  const h = photo.height * fit * camera.zoom;
  return { left: width / 2 - camera.x * w, top: height / 2 - camera.y * h, width: w, height: h };
}

export function ComparisonView({ before, after }: Props) {
  const [mode, setMode] = useState<Mode>('pair');
  const group = useId();
  return <section className="roi-comparison" aria-label="전후 사진 비교">
    <div className="roi-compare-dock roi-segment-dock">
      <div role="radiogroup" aria-label="비교 방식" className="roi-segment-track">
        {modes.map(choice => <label key={choice.id} title={choice.hint}>
          <input type="radio" name={group} value={choice.id} checked={mode === choice.id} onChange={() => setMode(choice.id)}/>
          <span>{choice.label}</span>
        </label>)}
      </div>
    </div>
    <PhotoCanvas key={JSON.stringify([before.id, after.id])} before={before} after={after} mode={mode}/>
  </section>;
}

function PhotoCanvas({ before, after, mode }: Props & { mode: Mode }) {
  const stage = useRef<HTMLDivElement>(null);
  const speedId = useId();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { camera, target, move, animate, zoomByWheel, stop, finish } = useCameraMotion();
  useLayoutEffect(finish, [mode, finish]);
  const [split, setSplit] = useState(50);
  const [showAfter, setShowAfter] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [panning, setPanning] = useState(false);
  const drag = useRef<{ x: number; y: number; pointer: number; w: number; h: number; camera: Camera } | null>(null);
  const isPair = mode === 'pair';
  const isDetail = mode === 'detail';
  const paneWidth = isPair ? Math.max(0, (size.width - 1) / 2) : size.width;
  const beforeFrame = frameFor(before, paneWidth, size.height, camera);
  const afterFrame = frameFor(after, paneWidth, size.height, camera);
  if (isDetail) {
    // Move both layers by the same screen distance, including edits with a different crop.
    afterFrame.left = beforeFrame.left + (beforeFrame.width - afterFrame.width) / 2;
    afterFrame.top = beforeFrame.top + (beforeFrame.height - afterFrame.height) / 2;
  }
  const changed = target.zoom !== 1 || target.x !== .5 || target.y !== .5;

  function zoomTo(update: Camera | ((view: Camera) => Camera), fitting = false) {
    if (drag.current) return;
    const frame = frameFor(before, paneWidth, size.height, fitCamera);
    animate(update, frame.width, frame.height, fitting);
  }

  useLayoutEffect(() => {
    const element = stage.current!;
    const update = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize(current => current.width === width && current.height === height ? current : { width, height });
    };
    update();
    const splitLayout = element.closest('.split');
    const observer = new ResizeObserver(() => {
      const progress = splitLayout ? Number(getComputedStyle(splitLayout).getPropertyValue('--panel-progress')) : 0;
      // Keep the fitted photo and its moving pane edge together on the same paint.
      if (progress > 0 && progress < 1) flushSync(update);
      else update();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mode]);

  // Same visibility-aware playback loop as roi-retouch's PhotoComparison.
  useEffect(() => {
    if (mode !== 'gif' || !playing) return;
    let timer: number | undefined;
    function syncPlayback() {
      window.clearInterval(timer);
      if (!document.hidden) timer = window.setInterval(() => setShowAfter(frame => !frame), 1000 / speed);
    }
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [mode, playing, speed]);

  function displayedFrame(edited: boolean) {
    return edited ? afterFrame : beforeFrame;
  }

  // Keep Ctrl+wheel and trackpad pinch inside the viewer.
  useEffect(() => {
    const element = stage.current!;
    function wheel(event: WheelEvent) {
      if (!(event.target instanceof Element)) return;
      const zooming = event.ctrlKey || event.metaKey;
      let pane = event.target.closest<HTMLElement>('.roi-viewer-pane');
      if (!pane && !zooming) return;
      event.preventDefault();
      if (!pane) {
        // The minimap can appear under the pointer midway through a wheel gesture.
        const panes = element.querySelectorAll<HTMLElement>('.roi-viewer-pane');
        pane = Array.from(panes).find(candidate => {
          const { left, right } = candidate.getBoundingClientRect();
          return event.clientX >= left && event.clientX <= right;
        }) ?? null;
        if (!pane) return;
      }
      const photo = pane.dataset.edited === 'true' ? after : before;
      const frame = frameFor(photo, paneWidth, size.height, fitCamera);
      if (!frame.width || !frame.height) return;
      const bounds = pane.getBoundingClientRect();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
      if (zooming) {
        if (!event.deltaY || drag.current) return;
        const dx = (event.clientX - bounds.left - paneWidth / 2) / frame.width;
        const dy = (event.clientY - bounds.top - size.height / 2) / frame.height;
        zoomByWheel(event.deltaY * unit, event.ctrlKey, dx, dy);
      } else {
        const sx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
        move(c => ({ ...c, x: clamp(c.x + sx * unit / (frame.width * c.zoom)),
          y: clamp(c.y + (event.shiftKey ? 0 : event.deltaY) * unit / (frame.height * c.zoom)) }));
      }
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [after, before, move, paneWidth, size.height, zoomByWheel]);

  function startPan(event: PointerEvent<HTMLDivElement>, edited: boolean) {
    const { width: w, height: h } = displayedFrame(edited);
    if ((event.button !== 0 && event.button !== 1) || !event.isPrimary || !w || !h) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId, w, h, camera: stop() };
    setPanning(true);
  }

  function movePan(event: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (!from || from.pointer !== event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    move({ ...from.camera, x: clamp(from.camera.x - (event.clientX - from.x) / from.w),
      y: clamp(from.camera.y - (event.clientY - from.y) / from.h) });
  }

  function keyboardPan(event: KeyboardEvent<HTMLDivElement>, edited: boolean) {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
    const { width, height } = displayedFrame(edited);
    if (event.key === '+' || event.key === '=') zoomTo(c => zoomAt(c, 1.25));
    else if (event.key === '-') zoomTo(c => zoomAt(c, .8));
    else if (event.key === '0') zoomTo(fitCamera, true);
    else {
      const delta = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] })[event.key];
      if (!delta || !width || !height) return;
      const step = event.shiftKey ? 120 : 32;
      move(c => ({ ...c, x: clamp(c.x + delta[0] * step / width), y: clamp(c.y + delta[1] * step / height) }));
    }
    event.preventDefault();
  }

  const wipe = detailWipe(beforeFrame, afterFrame, paneWidth, size.height, split);

  function imageLayer(edited: boolean) {
    const photo = edited ? after : before;
    const frame = displayedFrame(edited);
    // Keep the fitted image size fixed while zooming so each frame only changes the transform.
    const style = {
      width: frame.width / camera.zoom, height: frame.height / camera.zoom,
      transform: `translate(${frame.left}px, ${frame.top}px) scale(${camera.zoom})`,
    };
    return <img className="roi-viewer-image" data-edited={edited} style={style} src={photo.url}
      alt={(edited ? '후 · ' : '전 · ') + photo.name} draggable={false}/>;
  }

  function surface(edited: boolean) {
    const frame = displayedFrame(edited);
    return <div className={'roi-viewer-pane' + (panning ? ' is-panning' : '')} data-edited={edited}
      tabIndex={0} role="group" aria-label={isDetail ? '전후 사진 상세 비교' : edited ? '후 사진 보기' : '전 사진 보기'}
      onPointerDown={e => startPan(e, edited)} onPointerMove={movePan}
      onLostPointerCapture={e => { if (drag.current?.pointer === e.pointerId) { drag.current = null; setPanning(false); } }}
      onKeyDown={e => keyboardPan(e, edited)}
      onDoubleClick={e => {
        if (changed) { zoomTo(fitCamera, true); return; }
        if (!frame.width || !frame.height) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        zoomTo(c => zoomAt(c, 2, (e.clientX - bounds.left - paneWidth / 2) / frame.width,
          (e.clientY - bounds.top - size.height / 2) / frame.height));
      }}>
      {isDetail ? <>
        <div className="roi-wipe-layer" style={{ clipPath: 'inset(0 ' + (paneWidth - wipe.clipEdge) + 'px 0 0)' }}>{imageLayer(false)}</div>
        <div className="roi-wipe-layer" style={{ clipPath: 'inset(0 0 0 ' + wipe.clipEdge + 'px)' }}>{imageLayer(true)}</div>
        <div role="slider" className="roi-wipe-handle" tabIndex={0} aria-label="전후 비교 경계" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(split)} aria-valuetext={'전 사진 ' + Math.round(split) + '%'}
          style={{ left: wipe.edge, top: wipe.top, height: wipe.height }}
          onPointerDown={e => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.stopPropagation(); stop(); e.currentTarget.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId) || beforeFrame.width <= 0) return;
            e.stopPropagation();
            const bounds = e.currentTarget.parentElement!.getBoundingClientRect();
            setSplit(splitAt(e.clientX - bounds.left, beforeFrame));
          }}
          onDoubleClick={e => { e.stopPropagation(); setSplit(50); }}
          onKeyDown={e => {
            const next = ({ Home: 0, End: 100, ArrowLeft: split - 1, ArrowRight: split + 1, PageUp: split + 10, PageDown: split - 10 })[e.key];
            if (next !== undefined) { e.preventDefault(); e.stopPropagation(); stop(); setSplit(clamp(next, 0, 100)); }
          }}>
          <span className="roi-wipe-divider" aria-hidden="true"/>
          <span className="roi-wipe-grip" aria-hidden="true"><ChevronLeft size={13}/><ChevronRight size={13}/></span>
        </div>
      </> : imageLayer(edited)}
    </div>;
  }

  function caption(edited: boolean) {
    const photo = edited ? after : before;
    return <span className="roi-comparison-caption" title={photo.name}>
      <b>{edited ? '후' : '전'}</b><span>{photo.name}</span>
    </span>;
  }

  function minimap(edited: boolean) {
    const photo = edited ? after : before;
    const frame = displayedFrame(edited);
    if (!frame.width || !frame.height) return null;
    const x = clamp(-frame.left / frame.width);
    const y = clamp(-frame.top / frame.height);
    const endX = clamp((paneWidth - frame.left) / frame.width);
    const endY = clamp((size.height - frame.top) / frame.height);
    function mapPoint(event: PointerEvent<HTMLButtonElement>) {
      const box = event.currentTarget.getBoundingClientRect();
      move(view => ({ ...view, x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) }));
    }
    return <button type="button" className="roi-viewer-map" aria-label={(edited ? '후' : '전') + ' 사진 확대 위치 선택'}
      title="눌러서 이동 · Enter로 중앙 맞춤"
      style={{ width: Math.min(isPair ? 84 : 116, (isPair ? 62 : 84) * photo.width / photo.height), aspectRatio: photo.width / photo.height }}
      onPointerDown={e => { if (e.button === 0 && e.isPrimary) { e.currentTarget.setPointerCapture(e.pointerId); mapPoint(e); } }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) mapPoint(e); }}
      onClick={e => { if (e.detail === 0) move(view => ({ ...view, x: .5, y: .5 })); }}>
      <img src={photo.url} alt="" draggable={false}/>
      <span className="roi-viewport-box" style={{ left: x * 100 + '%', top: y * 100 + '%',
        width: (endX - x) * 100 + '%', height: (endY - y) * 100 + '%' }}/>
    </button>;
  }

  return <>
    <div ref={stage} className={'roi-photo-stage' + (isPair ? ' is-pair' : '')}>
      {surface(!isPair && !isDetail && showAfter)}
      {isPair && surface(true)}
      <div className="roi-viewer-navigation" role="group" aria-label="사진 내 현재 위치" data-visible={changed} inert={!changed}>
        {minimap(!isPair && !isDetail && showAfter)}{isPair && minimap(true)}
      </div>
    </div>
    <div className={'roi-captions' + (isPair || isDetail ? ' is-pair' : '')}>
      {caption(!isPair && !isDetail && showAfter)}
      {(isPair || isDetail) && caption(true)}
    </div>
    <div className="roi-controls">
      <div className="roi-compare-dock roi-zoom" role="group" aria-label="사진 확대·축소">
        <button type="button" aria-label="축소" title="축소 (−)" onClick={() => zoomTo(c => zoomAt(c, .8))} disabled={target.zoom <= minZoom}><Minus size={16}/></button>
        <select aria-label="화면 맞춤 대비 배율" title="배율 선택" value={target.zoom}
          onChange={e => { const zoom = Number(e.currentTarget.value); zoomTo(c => ({ ...c, zoom })); }}>
          {!zoomPresets.includes(target.zoom) && <option value={target.zoom}>{Math.round(target.zoom * 100)}%</option>}
          {zoomPresets.map(zoom => <option key={zoom} value={zoom}>{Math.round(zoom * 100)}%</option>)}
        </select>
        <button type="button" aria-label="확대" title="확대 (+)" onClick={() => zoomTo(c => zoomAt(c, 1.25))} disabled={target.zoom >= maxZoom}><Plus size={16}/></button>
        <span className="roi-control-divider" aria-hidden="true"/>
        <button type="button" aria-label="화면 맞춤" title="화면 맞춤 (0)" disabled={!changed} onClick={() => zoomTo(fitCamera, true)}><Maximize size={16}/></button>
      </div>
      {mode === 'gif' && <div className="roi-compare-dock roi-playback" role="group" aria-label="교차 재생">
        <button type="button" onClick={() => setPlaying(value => !value)} aria-label={playing ? '일시정지' : '재생'} title={playing ? '일시정지' : '재생'}>
          {playing ? <Pause size={16}/> : <Play size={16}/>}
        </button>
        <input id={speedId} type="range" min={.5} max={3} step={.25} value={speed} aria-label="전환 속도"
          aria-valuetext={speed + '배속'} onChange={event => setSpeed(event.currentTarget.valueAsNumber)}/>
        <output htmlFor={speedId}>{speed}×</output>
      </div>}
    </div>
  </>;
}
