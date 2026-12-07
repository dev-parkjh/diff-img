import type { PhotoFeatures } from "./similarity";
import { photoPath } from "./photoPath.ts";

export interface LibraryPhoto {
  id: string;
  name: string;
  relativePath?: string;
  lastModified?: number;
  width: number;
  height: number;
  url: string;
  thumbnailUrl: string;
  features: PhotoFeatures;
}

interface LibraryState {
  photos: LibraryPhoto[];
  progress: { completed: number; total: number } | null;
  notice: string | null;
}

interface ImportSession {
  files: File[];
  batchEnds: Set<number>;
  controller: AbortController;
  done?: Promise<void>;
}

type ReadPhoto = (file: File, id: string, signal: AbortSignal) => Promise<LibraryPhoto>;

interface LibraryEntry {
  file: File;
  photo: LibraryPhoto;
}

function releasePhoto(photo: LibraryPhoto) {
  URL.revokeObjectURL(photo.url);
  URL.revokeObjectURL(photo.thumbnailUrl);
}

async function sameBytes(left: File, right: File, signal: AbortSignal) {
  if (left === right) return true;
  // Same names and file sizes occur across cameras. Read only these collisions.
  const chunkSize = 256 * 1024;
  for (let start = 0; start < left.size; start += chunkSize) {
    signal.throwIfAborted();
    const [a, b] = await Promise.all(
      [left, right].map(file => file.slice(start, start + chunkSize).arrayBuffer()),
    );
    const other = new Uint8Array(b);
    if (new Uint8Array(a).some((value, index) => value !== other[index])) return false;
  }
  return true;
}

export class PhotoLibrary {
  private readPhoto: ReadPhoto;
  private entries = new Map<string, LibraryEntry>();
  private listeners = new Set<() => void>();
  private state: LibraryState = { photos: [], progress: null, notice: null };
  private current: ImportSession | null = null;
  private nextId = 1;

  constructor(readPhoto: ReadPhoto) {
    this.readPhoto = readPhoto;
  }

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(patch: Partial<LibraryState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(listener => listener());
  }

  private photos() {
    return Array.from(this.entries.values(), entry => entry.photo);
  }

  private async findDuplicate(file: File, signal: AbortSignal) {
    for (const entry of this.entries.values()) {
      if (file.name !== entry.file.name || file.size !== entry.file.size) continue;
      if (await sameBytes(file, entry.file, signal)) return entry;
    }
  }

  addFiles = (files: Iterable<File> | ArrayLike<File>): Promise<void> => {
    const selected = Array.from(files);
    if (!selected.length) return Promise.resolve();
    const session: ImportSession = this.current ?? {
      files: [], batchEnds: new Set(), controller: new AbortController(),
    };
    this.current = session;
    for (const file of selected) session.files.push(file);
    session.batchEnds.add(session.files.length);
    session.done ??= Promise.resolve().then(() => this.readQueue(session));
    this.publish({
      progress: { completed: this.state.progress?.completed ?? 0, total: session.files.length },
      notice: null,
    });
    return session.done;
  };

  private async readQueue(session: ImportSession) {
    const { signal } = session.controller;
    let duplicates = 0;
    let updatedPaths = 0;
    let failures = 0;
    const failedNames: string[] = [];
    let lastUpdate = -Infinity;

    for (let i = 0; i < session.files.length; i++) {
      if (signal.aborted) return;
      const file = session.files[i];
      try {
        const duplicate = await this.findDuplicate(file, signal);
        if (signal.aborted) return;
        if (duplicate) {
          const relativePath = photoPath(file);
          if (relativePath && !duplicate.photo.relativePath && this.entries.has(duplicate.photo.id)) {
            duplicate.photo = { ...duplicate.photo, relativePath };
            updatedPaths++;
          } else {
            duplicates++;
          }
        } else {
          const photo = await this.readPhoto(file, `photo-${this.nextId++}`, signal);
          if (signal.aborted) {
            releasePhoto(photo);
            return;
          }
          this.entries.set(photo.id, { file, photo });
        }
      } catch {
        if (signal.aborted) return;
        failures++;
        if (failedNames.length < 2) failedNames.push(file.name);
      }
      if (signal.aborted) return;
      const completed = i + 1;
      if (completed === session.files.length) continue;
      const progress = { completed, total: session.files.length };
      if (session.batchEnds.has(completed)) {
        this.publish({ photos: this.photos(), progress });
        lastUpdate = performance.now();
      } else if (performance.now() - lastUpdate >= 160) {
        this.publish({ progress });
        lastUpdate = performance.now();
      }
    }
    if (signal.aborted) return;

    const messages: string[] = [];
    if (failures) {
      const extra = failures > failedNames.length ? ` 외 ${failures - failedNames.length}개` : "";
      messages.push(`${failedNames.join(", ")}${extra} 파일을 읽을 수 없습니다.`);
    }
    if (duplicates) messages.push(`이미 추가한 사진 ${duplicates}장을 건너뛰었습니다.`);
    if (updatedPaths) messages.push(`기존 사진 ${updatedPaths}장의 폴더 정보를 반영했습니다.`);
    this.current = null;
    this.publish({ photos: this.photos(), progress: null, notice: messages.join(" ") || null });
  }

  removePhoto = (id: string) => {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    this.publish({ photos: this.state.photos.filter(photo => photo.id !== id) });
    releasePhoto(entry.photo);
  };

  clearNotice = () => this.publish({ notice: null });

  dispose = () => {
    this.current?.controller.abort();
    this.current = null;
    this.entries.forEach(({ photo }) => releasePhoto(photo));
    this.entries.clear();
    this.publish({ photos: [], progress: null, notice: null });
  };
}
