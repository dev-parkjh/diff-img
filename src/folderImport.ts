import { withPhotoPath } from './photoPath.ts';

const imageExtension = /\.(?:avif|bmp|gif|heic|heif|ico|jfif|jpe?g|jxl|png|svg|tiff?|webp)$/i;

function isPhoto(file: File) {
  if (file.name.startsWith('._') || file.name === '.DS_Store') return false;
  if (file.webkitRelativePath?.split('/').includes('__MACOSX')) return false;
  return file.type.startsWith('image/') || imageExtension.test(file.name);
}

export function folderPhotoFiles(files: Iterable<File> | ArrayLike<File>): File[] {
  return Array.from(files).filter(isPhoto);
}

interface LocalDirectoryHandle {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<LocalDirectoryHandle | FileSystemFileHandle>;
}

declare global {
  interface Window {
    showDirectoryPicker?(options: { mode: 'read' }): Promise<LocalDirectoryHandle>;
  }
}

export function supportsLocalFolderPicker() {
  return typeof window.showDirectoryPicker === 'function';
}

export async function pickLocalFolder(onReading?: () => void) {
  if (!window.showDirectoryPicker) throw new DOMException('폴더 열기를 지원하지 않습니다.', 'NotSupportedError');
  let root: LocalDirectoryHandle;
  try {
    // Browsers require the picker call to happen during the original user gesture.
    root = await window.showDirectoryPicker({ mode: 'read' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }

  onReading?.();
  const files: File[] = [];
  let unreadable = 0;
  async function visit(directory: LocalDirectoryHandle, path: string) {
    if (directory.name === '__MACOSX') return;
    for await (const child of directory.values()) {
      try {
        if (child.kind === 'directory') {
          await visit(child, path + '/' + child.name);
        } else {
          const file = await child.getFile();
          if (isPhoto(file)) files.push(withPhotoPath(file, path + '/' + file.name));
        }
      } catch {
        unreadable++;
      }
    }
  }
  await visit(root, root.name);
  return { files, unreadable };
}

export async function readPhotoDrop(transfer: DataTransfer) {
  const roots: (FileSystemEntry | File)[] = [];
  let unreadable = 0;
  // The drag data store can only be read synchronously during the drop event.
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind !== 'file') continue;
    try {
      const root = item.webkitGetAsEntry?.() ?? item.getAsFile();
      if (root) roots.push(root);
    } catch {
      unreadable++;
    }
  }
  if (!roots.length) return { files: folderPhotoFiles(transfer.files), unreadable };

  const files: File[] = [];
  async function visit(entry: FileSystemEntry, directory = '') {
    try {
      if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        if (isPhoto(file)) files.push(withPhotoPath(file, directory && directory + '/' + file.name));
      } else if (entry.isDirectory && entry.name !== '__MACOSX') {
        const childDirectory = directory ? directory + '/' + entry.name : entry.name;
        const reader = (entry as FileSystemDirectoryEntry).createReader();
        // Chromium may return just the first 100 entries in a read.
        for (;;) {
          const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
          if (!batch.length) break;
          for (const child of batch) await visit(child, childDirectory);
        }
      }
    } catch {
      // Unreadable children should leave their siblings available for comparison.
      unreadable++;
    }
  }
  for (const root of roots) {
    if ('isDirectory' in root) await visit(root);
    else if (isPhoto(root)) files.push(root);
  }
  return { files, unreadable };
}
