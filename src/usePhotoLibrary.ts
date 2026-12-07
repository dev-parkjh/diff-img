import { useEffect, useState, useSyncExternalStore } from "react";
import { PhotoLibrary, type LibraryPhoto } from "./photoLibrary";
import { photoPath } from "./photoPath";
import { extractFeatures } from "./similarity";

export type { LibraryPhoto } from "./photoLibrary";

function downsample(image: CanvasImageSource, width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("사진을 읽을 캔버스를 만들 수 없습니다.");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function readLocalPhoto(file: File, id: string, signal: AbortSignal): Promise<LibraryPhoto> {
  signal.throwIfAborted();
  const url = URL.createObjectURL(file);
  const image = new Image();
  const cancelDecode = () => image.removeAttribute("src");
  signal.addEventListener("abort", cancelDecode, { once: true });
  try {
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error("사진 크기를 확인할 수 없습니다.");

    const thumbnail = downsample(image, width, height, 256).canvas;
    const sample = downsample(thumbnail, thumbnail.width, thumbnail.height, 96);
    const pixels = sample.context.getImageData(0, 0, sample.canvas.width, sample.canvas.height);
    const features = extractFeatures(pixels.data, pixels.width, pixels.height);
    const blob = await new Promise<Blob | null>(resolve => thumbnail.toBlob(resolve, "image/jpeg", 0.86));
    signal.throwIfAborted();
    if (!blob) throw new Error("썸네일을 만들 수 없습니다.");

    return { id, name: file.name, relativePath: photoPath(file), lastModified: file.lastModified,
      width, height, url, thumbnailUrl: URL.createObjectURL(blob), features };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  } finally {
    signal.removeEventListener("abort", cancelDecode);
    cancelDecode();
  }
}

export function usePhotoLibrary() {
  const [library] = useState(() => new PhotoLibrary(readLocalPhoto));
  const state = useSyncExternalStore(library.subscribe, library.getSnapshot);
  useEffect(() => library.dispose, [library]);
  return { ...state, addFiles: library.addFiles, removePhoto: library.removePhoto, clearNotice: library.clearNotice };
}
