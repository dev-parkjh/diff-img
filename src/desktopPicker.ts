import { withPhotoPath } from './photoPath.ts';

interface DesktopPhotoPicker {
  open(): Promise<{ id: number; count: number; unreadable: number } | null>;
  read(id: number, index: number): Promise<{
    bytes: ArrayBuffer; name: string; type: string; lastModified: number; relativePath?: string;
  } | null>;
  release(id: number): Promise<void>;
}

declare global {
  interface Window { photoPicker?: DesktopPhotoPicker }
}

export function hasDesktopPicker() {
  return !!window.photoPicker;
}

export async function pickDesktopPhotos(onProgress?: (read: number, total: number) => void) {
  const picker = window.photoPicker;
  if (!picker) throw new Error('사진 선택 창을 열 수 없습니다.');
  const selection = await picker.open();
  if (!selection) return null;

  const files: File[] = [];
  let unreadable = selection.unreadable;
  try {
    onProgress?.(0, selection.count);
    for (let index = 0; index < selection.count; index++) {
      const photo = await picker.read(selection.id, index);
      if (photo) {
        const file = new File([photo.bytes], photo.name, { type: photo.type, lastModified: photo.lastModified });
        files.push(withPhotoPath(file, photo.relativePath));
      } else unreadable++;
      onProgress?.(index + 1, selection.count);
    }
  } finally {
    await picker.release(selection.id);
  }
  return { files, unreadable };
}
