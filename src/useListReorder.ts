import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { ListMove } from './libraryOrder';

function listItem(button: HTMLButtonElement) {
  const item = button.closest<HTMLElement>('[data-order-id]')!;
  const list = item.parentElement!;
  const peers = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-order-id]'));
  return { item, list, peers, index: peers.indexOf(item) };
}

export function useListReorder(onMove: (move: ListMove) => void, rows: readonly unknown[]) {
  const cancel = useRef<() => void>(undefined);
  const suppressClick = useRef(false);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => () => cancel.current?.(), [rows]);

  function move({ item, list, peers }: ReturnType<typeof listItem>, target: HTMLElement) {
    const index = peers.indexOf(target);
    if (item === target || index < 0) return;
    const groupId = list.dataset.groupId;
    onMove({ groupId, from: item.dataset.orderId!, to: target.dataset.orderId! });
    setAnnouncement(`${groupId ? '사진' : '그룹'}을 ${peers.length}개 중 ${index + 1}번째로 옮겼습니다.`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const button = event.currentTarget;
    const source = listItem(button);
    const { peers, index } = source;
    const target = peers[index + (event.key === 'ArrowUp' ? -1 : 1)];
    if (!target) return;
    move(source, target);
    requestAnimationFrame(() => {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: 'nearest' });
    });
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || cancel.current) return;
    suppressClick.current = false;
    const button: HTMLButtonElement = event.currentTarget;
    // Thumbnails are touch handles. Swiping the name still scrolls the panel.
    if (event.pointerType === 'touch' && !(event.target as Element).closest('.group-previews, img')) return;
    const source = listItem(button);
    const { item, list, peers, index } = source;
    if (peers.length < 2) return;
    const scroll = button.closest<HTMLElement>('.panel-scroll')!;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const controller = new AbortController();
    const { signal } = controller;
    let target: HTMLElement | undefined;
    let preview: HTMLButtonElement | undefined;
    let frame = 0;

    function dropIndex(x: number, y: number) {
      let hit = document.elementFromPoint(x, y);
      if (hit === list) {
        // Dropping in the gap between groups inserts at that boundary.
        const next = peers.findIndex(peer => peer.getBoundingClientRect().top > y);
        if (next === -1) return peers.length - 1;
        return next > index ? next - 1 : next;
      }
      // A nested photo can stand for its whole group, but never for a photo in another list.
      while (hit && hit.parentElement !== list) hit = hit.parentElement;
      return hit instanceof HTMLElement ? peers.indexOf(hit) : -1;
    }

    function update(x: number, y: number, autoScroll = true) {
      cancelAnimationFrame(frame);
      const bounds = scroll.getBoundingClientRect();
      const inside = x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom;
      const to = inside ? dropIndex(x, y) : -1;
      const next = to !== index ? peers[to] : undefined;
      if (target !== next) {
        if (target) delete target.dataset.insert;
        target = next;
        if (target) target.dataset.insert = to < index ? 'before' : 'after';
      }
      if (!inside || !autoScroll) return;
      const edge = 36;
      const delta = Math.max(0, y - bounds.bottom + edge) - Math.max(0, bounds.top + edge - y);
      if (!delta) return;
      const previous = scroll.scrollTop;
      scroll.scrollTop += Math.sign(delta) * Math.ceil(Math.abs(delta) / 3);
      if (scroll.scrollTop !== previous) frame = requestAnimationFrame(() => update(x, y));
    }

    function drag(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return;
      if (!preview) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
        suppressClick.current = true;
        preview = button.cloneNode(true) as HTMLButtonElement;
        preview.inert = true;
        preview.classList.add('order-preview');
        const bounds = button.getBoundingClientRect();
        preview.style.width = bounds.width + 'px';
        preview.style.left = bounds.left + 'px';
        document.body.append(preview);
        item.dataset.moving = 'true';
      }
      preview.style.transform = `translateY(${e.clientY}px) translateY(-50%)`;
      update(e.clientX, e.clientY);
    }

    function finish() {
      controller.abort();
      cancel.current = undefined;
      cancelAnimationFrame(frame);
      if (target) delete target.dataset.insert;
      delete item.dataset.moving;
      preview?.remove();
      if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    }
    button.setPointerCapture(pointerId);
    cancel.current = finish;
    button.addEventListener('pointermove', drag, { signal });
    button.addEventListener('pointerup', e => {
      if (e.pointerId !== pointerId) return;
      if (preview) update(e.clientX, e.clientY, false);
      finish();
      if (target) move(source, target);
    }, { signal });
    button.addEventListener('lostpointercapture', finish, { signal });
    button.addEventListener('pointercancel', finish, { signal });
    window.addEventListener('blur', finish, { signal });
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        suppressClick.current = true;
        finish();
      }
    }, { capture: true, signal });
  }

  function onClickCapture(event: MouseEvent) {
    if (suppressClick.current && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return { announcement, handle: { onPointerDown, onKeyDown, onClickCapture, 'data-reorder': true,
    'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown' } };
}
