import { useEffect, useMemo, useState } from 'react';
import GroupWorker from './groupWorker?worker&inline';
import { groupPhotos } from './similarity';
import type { LibraryPhoto } from './usePhotoLibrary';

export function usePhotoGroups(photos: readonly LibraryPhoto[]) {
  const [result, setResult] = useState<{ source: readonly LibraryPhoto[]; ids: string[][] }>({ source: [], ids: [] });

  useEffect(() => {
    if (!photos.length) {
      setResult(previous => previous.ids.length ? { source: photos, ids: [] } : previous);
      return;
    }
    const input = photos.map(({ id, features }) => ({ id, features }));
    let worker: Worker | undefined;
    let active = true;
    function finish(ids: string[][]) {
      if (active) setResult({ source: photos, ids });
      worker?.terminate();
    }
    function fallback() {
      if (active) finish(groupPhotos(input).map(group => group.map(photo => photo.id)));
    }
    try {
      worker = new GroupWorker();
      worker.onmessage = (event: MessageEvent<string[][]>) => finish(event.data);
      worker.onerror = fallback;
      worker.postMessage(input);
    } catch {
      fallback();
    }
    return () => { active = false; worker?.terminate(); };
  }, [photos]);

  const groups = useMemo(() => {
    const byId = new Map(photos.map(photo => [photo.id, photo]));
    return result.ids.map(ids => ids.flatMap(id => byId.get(id) ?? [])).filter(group => group.length);
  }, [photos, result.ids]);
  return { groups, grouping: photos.length > 0 && result.source !== photos };
}
