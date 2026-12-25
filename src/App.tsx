import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Images, LoaderCircle, PanelRight, X } from 'lucide-react';
import { ComparisonView } from './compare/ComparisonView';
import { folderPhotoFiles, pickLocalFolder, readPhotoDrop, supportsLocalFolderPicker } from './folderImport';
import { ImportButton } from './ImportButton';
import { libraryRows, reorderLibrary, type ListMove } from './libraryOrder';
import { PairPicker } from './PairPicker';
import { PhotoLibraryPanel } from './PhotoLibraryPanel';
import { defaultPair, resolveSelection, selectPhoto, type PairSelection, type PhotoSide } from './selection';
import { usePhotoGroups } from './usePhotoGroups';
import { usePhotoLibrary, type LibraryPhoto } from './usePhotoLibrary';

const panelQuery = '(max-width: 760px)';
const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

export function App() {
  const { photos, progress, notice, addFiles, removePhoto, clearNotice } = usePhotoLibrary();
  const { groups, grouping } = usePhotoGroups(photos);
  const [listOrder, setListOrder] = useState<string[]>([]);
  const rows = useMemo(() => libraryRows(groups, listOrder), [groups, listOrder]);
  const [selection, setSelection] = useState<PairSelection & { manual?: boolean }>({});
  const manualPairs = useRef(new Map<string, PairSelection>());
  const [compactLayout, setCompactLayout] = useState(() => window.matchMedia(panelQuery).matches);
  const [panelOpen, setPanelOpen] = useState(!compactLayout);
  const [dragging, setDragging] = useState(false);
  const [pendingDrops, setPendingDrops] = useState(0);
  const [readingFolder, setReadingFolder] = useState(false);
  const [sourceNotice, setSourceNotice] = useState('');
  const [localFolderBlocked, setLocalFolderBlocked] = useState(false);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const choosing = useRef(false);
  const sessionOpen = useRef(true);
  const useLocalFolder = !localFolderBlocked && supportsLocalFolderPicker();
  const panelButton = useRef<HTMLButtonElement>(null);
  const panelCloseButton = useRef<HTMLButtonElement>(null);
  const { group, before, after } = useMemo(
    () => resolveSelection(groups, selection, !selection.manual), [groups, selection]);
  const showPanel = !!before && panelOpen;
  const beforeId = before?.id;
  const afterId = after?.id;
  const busyText = progress ? `사진 읽는 중 · ${progress.completed} / ${progress.total}` :
    readingFolder ? '하위 폴더에서 사진을 찾는 중' : pendingDrops ? '사진을 찾는 중' : grouping ? '비슷한 사진 분류 중' : '';
  const importNotice = [sourceNotice, notice].filter(Boolean).join(' ');

  useLayoutEffect(() => {
    sessionOpen.current = true;
    return () => { sessionOpen.current = false; };
  }, []);

  useEffect(() => {
    // The viewer and wipe handle focus themselves during pointerdown for arrow keys.
    // Switch off focus rings in capture, before either control moves focus.
    const root = document.documentElement;
    function showOnTab(event: KeyboardEvent) {
      if (event.key === 'Tab') root.classList.add('keyboard-nav');
    }
    function hideRings() { root.classList.remove('keyboard-nav'); }
    window.addEventListener('keydown', showOnTab, true);
    window.addEventListener('pointerdown', hideRings, true);
    return () => {
      window.removeEventListener('keydown', showOnTab, true);
      window.removeEventListener('pointerdown', hideRings, true);
      hideRings();
    };
  }, []);

  // The automatic IDs track which group is open. Only a user's choices pin its two sides.
  useLayoutEffect(() => {
    if (grouping) return;
    const hasAnchor = group.some(photo => photo.id === selection.beforeId || photo.id === selection.afterId);
    if (!hasAnchor && !afterId) {
      if (selection.beforeId || selection.afterId) setSelection({});
      return;
    }
    const manual = !!selection.manual && hasAnchor && !!afterId;
    if (manual) {
      const pair = { beforeId, afterId };
      for (const photo of group) manualPairs.current.set(photo.id, pair);
    }
    if (beforeId !== selection.beforeId || afterId !== selection.afterId || manual !== !!selection.manual) {
      setSelection({ beforeId, afterId, manual });
    }
  }, [grouping, group, selection, beforeId, afterId]);

  useEffect(() => {
    const media = window.matchMedia(panelQuery);
    const update = () => {
      if (media.matches && document.getElementById('photo-library')?.contains(document.activeElement)) {
        panelButton.current?.focus({ preventScroll: true });
      }
      setCompactLayout(media.matches);
      setPanelOpen(!media.matches);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (showPanel && compactLayout) panelCloseButton.current?.focus({ preventScroll: true });
  }, [showPanel, compactLayout]);

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        importButton.current?.click();
      }
      if (event.key === 'Escape' && showPanel && compactLayout) closePanel();
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [showPanel, compactLayout]);

  function groupSelection(next: LibraryPhoto[]) {
    if (next === group) return { beforeId, afterId, manual: selection.manual };
    const saved = next.find(photo => {
      const pair = manualPairs.current.get(photo.id);
      return pair && (pair.beforeId === photo.id || pair.afterId === photo.id);
    });
    return { ...defaultPair(next, saved && manualPairs.current.get(saved.id)), manual: !!saved && next.length > 1 };
  }

  function pickGroup(next: LibraryPhoto[], memberId?: string) {
    const pair = groupSelection(next);
    if (memberId && next.length > 1 && memberId !== pair.beforeId) {
      setSelection({ ...selectPhoto(next, pair, 'after', memberId), manual: true });
    } else {
      setSelection(pair);
    }
    if (compactLayout) closePanel();
  }

  function pickPhoto(next: LibraryPhoto[], side: PhotoSide, id: string) {
    const pair = groupSelection(next);
    setSelection({ ...selectPhoto(next, pair, side, id), manual: true });
  }

  function reorder(move: ListMove) {
    const next = reorderLibrary(rows, move);
    if (next) setListOrder(next);
  }

  function closePanel() {
    setPanelOpen(false);
    panelButton.current?.focus();
  }

  function importPhotos(files: File[], message = '') {
    // A folder scan can finish after the user has left this page.
    if (!sessionOpen.current) return;
    clearNotice();
    setSourceNotice(message);
    if (files.length) void addFiles(files);
  }

  function importResult({ files, unreadable }: { files: File[]; unreadable: number }, emptyMessage: string) {
    importPhotos(files, unreadable ? `읽을 수 없는 항목 ${unreadable}개를 건너뛰었습니다.` :
      files.length ? '' : emptyMessage);
  }

  async function chooseFolder() {
    if (choosing.current) return;
    if (!useLocalFolder) {
      const input = folderInput.current;
      if (input) {
        input.setAttribute('webkitdirectory', '');
        input.click();
      }
      return;
    }
    choosing.current = true;
    try {
      const result = await pickLocalFolder(() => setReadingFolder(true));
      if (result) importResult(result, '선택한 폴더와 하위 폴더에서 사진을 찾지 못했습니다.');
    } catch (error) {
      if (error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'NotSupportedError')) {
        setLocalFolderBlocked(true);
        importPhotos([], '이 창에서는 로컬 폴더 열기를 사용할 수 없습니다. 폴더를 끌어다 놓거나 폴더 선택을 다시 눌러 주세요.');
      } else {
        importPhotos([], '폴더를 읽을 수 없습니다. 사진을 직접 선택하거나 폴더를 끌어다 놓으세요.');
      }
    } finally {
      choosing.current = false;
      setReadingFolder(false);
    }
  }

  const picker = (initial = false) => <ImportButton initial={initial} triggerRef={importButton}
    usesBrowserFolderInput={!useLocalFolder}
    onFiles={() => fileInput.current?.click()} onFolder={chooseFolder} />;

  async function importDrop(transfer: DataTransfer) {
    setPendingDrops(count => count + 1);
    try {
      importResult(await readPhotoDrop(transfer), '가져올 사진을 찾지 못했습니다.');
    } catch {
      importPhotos([], '놓은 항목을 열 수 없습니다. 사진 또는 폴더를 다시 선택하세요.');
    } finally {
      setPendingDrops(count => count - 1);
    }
  }

  return <main className="workspace"
    onDragEnter={event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current++;
      setDragging(true);
    }}
    onDragOver={event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }}
    onDragLeave={event => {
      if (!dragDepth.current) return;
      event.preventDefault();
      if (!--dragDepth.current) setDragging(false);
    }}
    onDrop={event => {
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      if (hasFiles(event)) void importDrop(event.dataTransfer);
    }}>
    <input ref={fileInput} type="file" accept="image/*" multiple hidden aria-label="가져올 이미지 파일"
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        if (files.length) importPhotos(files);
      }} />
    <input ref={folderInput} type="file" multiple hidden aria-label="가져올 사진 폴더"
      onChange={event => {
        const files = folderPhotoFiles(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        importPhotos(files, files.length ? '' : '선택한 폴더와 하위 폴더에서 사진을 찾지 못했습니다.');
      }} />
    {before ? <>
      <header className="toolbar" aria-label="사진 도구">
        <span className="library-total">사진 {photos.length.toLocaleString('ko-KR')}장</span>
        <div className="toolbar-actions">
          {picker()}
          <button type="button" className="icon-button panel-toggle" ref={panelButton}
            title={panelOpen ? '사진 목록 닫기' : '사진 목록 열기'} aria-label={panelOpen ? '사진 목록 닫기' : '사진 목록 열기'}
            aria-expanded={panelOpen} aria-controls="photo-library" onClick={() => setPanelOpen(open => !open)}>
            <PanelRight size={18} aria-hidden="true" /></button>
        </div>
      </header>

      <div className="split" data-panel-open={panelOpen}>
        <div className="editor" inert={compactLayout && panelOpen}>
          {after ? <>
            <ComparisonView before={before} after={after} />
            <PairPicker choices={rows.find(row => row.group === group)?.members ?? group}
              before={before} after={after} onPick={(side, id) => pickPhoto(group, side, id)} />
          </> :
            <section className="single-stage" aria-label="개별 사진 미리보기">
              <div className="single-image"><img src={before.url} alt={before.name} draggable={false} /></div>
              <h2 className="filename" title={before.name}>{before.name}</h2>
              <p>비슷한 사진을 추가하면 같은 그룹에서 비교할 수 있습니다.</p>
            </section>}
        </div>
        <button type="button" className="panel-backdrop" tabIndex={-1} inert={!panelOpen}
          aria-label="사진 목록 닫기" onClick={closePanel} />
        <div className="library-rail" inert={!panelOpen}>
          <PhotoLibraryPanel rows={rows} activeGroup={group} beforeId={beforeId} afterId={afterId} onReorder={reorder}
            onGroup={pickGroup} onPick={pickPhoto} closeButtonRef={panelCloseButton} onClose={closePanel}
            onRemove={id => { manualPairs.current.delete(id); removePhoto(id); }} />
        </div>
      </div>
    </> : <section className="start">
      <div className="start-action">
        {busyText ? <>
          <LoaderCircle className="spin" size={26} aria-hidden="true" />
          <h1>사진을 준비하고 있습니다</h1>
          <p role="status">{busyText}</p>
        </> : <>
          <h1>비교할 사진을 선택하세요</h1>
          <p>사진이나 폴더를 끌어다 놓으세요.<br />하위 폴더의 사진까지 이 기기에서만 분류하고 비교합니다.</p>
          {picker(true)}
        </>}
      </div>
    </section>}

    {(importNotice || (before && busyText)) && <div className="notice" role="status">
      {!importNotice && before && busyText && <LoaderCircle className="spin" size={16} />}
      <span>{importNotice || busyText}</span>
      {importNotice && <button type="button" className="icon-button" aria-label="알림 닫기"
        onClick={() => { setSourceNotice(''); clearNotice(); }}><X size={15} /></button>}
    </div>}
    {dragging && <div className="drop-overlay"><span><Images size={21} />놓아서 사진 추가</span></div>}
  </main>;
}
