interface PhotoFrame {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Keep the divider on the same point of the before photo, even beyond the viewport.
export function detailWipe(before: PhotoFrame, after: PhotoFrame, paneWidth: number, paneHeight: number, split: number) {
  const edge = before.left + before.width * split / 100;
  // At either endpoint show the entire selected photo, including a wider edit's margins.
  let mask = edge;
  if (split === 0) mask = Math.min(edge, after.left);
  if (split === 100) mask = Math.max(edge, after.left + after.width);
  const top = Math.max(0, before.top);
  const bottom = Math.min(paneHeight, before.top + before.height);
  return {
    edge,
    clipEdge: Math.max(0, Math.min(mask, paneWidth)),
    top,
    height: Math.max(0, bottom - top),
  };
}

export function splitAt(paneX: number, frame: PhotoFrame) {
  return 100 * Math.max(0, Math.min(1, (paneX - frame.left) / frame.width));
}
