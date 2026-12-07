import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Images, LoaderCircle, PanelRight, X } from 'lucide-react';
import { ComparisonView } from './compare/ComparisonView';
import { hasDesktopPicker, pickDesktopPhotos } from './desktopPicker';
import { folderPhotoFiles, pickLocalFolder, readPhotoDrop, supportsLocalFolderPicker } from './folderImport';
import { ImportButton } from './ImportButton';
import { PairPicker } from './PairPicker';
import { PhotoLibraryPanel } from './PhotoLibraryPanel';
import { defaultPair, resolveSelection, type PairSelection } from './selection';
import { usePhotoGroups } from './usePhotoGroups';
import { usePhotoLibrary, type LibraryPhoto } from './usePhotoLibrary';

const panelQuery = '(max-width: 760px)';
const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
const titlebar = window.location.protocol === 'file:' ? new URLSearchParams(window.location.search).get('titlebar') : null;

export function App() {
  const { photos, progress, notice, addFiles, removePhoto, clearNotice } = usePhotoLibrary();
  const { groups, grouping } = usePhotoGroups(photos);
  const [selection, setSelection] = useState<PairSelection & { manual?: boolean }>({});
  const manualPairs = useRef(new Map<string, PairSelection>());
  const [compactLayout, setCompactLayout] = useState(() => window.matchMedia(panelQuery).matches);
  const [panelOpen, setPanelOpen] = useState(!compactLayout);
  const [dragging, setDragging] = useState(false);
  const [pendingDrops, setPendingDrops] = useState(0);
  const [pickerProgress, setPickerProgress] = useState('');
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
  const beforeId = before?.id;
  const afterId = after?.id;
  const busyText = progress ? `사진 읽는 중 · ${progress.completed} / ${progress.total}` :
    pickerProgress || (pendingDrops ? '사진을 찾는 중' : grouping ? '비슷한 사진 분류 중' : '');
  const importNotice = [sourceNotice, notice].filter(Boolean).join(' ');

  useLayoutEffect(() => {
    sessionOpen.current = true;
    return () => { sessionOpen.current = false; };
  }, []);

  // The automatic IDs track which group is open. Only a user's choices pin its two sides.
  useLayoutEffect(() => {
    if (grouping) return;
    const hasAnchor = group.some(photo => photo.id === selection.beforeId || photo.id === selection.afterId);
    if (!hasAnchor && !afterId) {
      if (selection.beforeId || selection.afterId) setSelection({});
      return;
    }
    const manual = !!selection.manual && hasAnchor;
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
      if (media.matches && document.activeElement?.closest('#photo-library')) panelButton.current?.focus({ preventScroll: true });
      setCompactLayout(media.matches);
      setPanelOpen(!media.matches);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (panelOpen && compactLayout) panelCloseButton.current?.focus({ preventScroll: true });
  }, [panelOpen, compactLayout]);

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        importButton.current?.click();
      }
      if (event.key === 'Escape' && panelOpen && compactLayout) {
        setPanelOpen(false);
        panelButton.current?.focus();
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [panelOpen, compactLayout]);

  function pickGroup(next: LibraryPhoto[], memberId?: string) {
    const members = new Set(next.map(photo => photo.id));
    const saved = next.map(photo => manualPairs.current.get(photo.id))
      .find(pair => pair?.beforeId && members.has(pair.beforeId));
    const pair = saved ?? defaultPair(next);
    if (memberId && next.length > 1 && memberId !== pair.beforeId) {
      setSelection({ beforeId: pair.beforeId, afterId: memberId, manual: true });
    } else {
      setSelection({ ...pair, manual: !!saved });
    }
    if (compactLayout) closePanel();
  }

  function pickPhoto(side: 'before' | 'after', id: string) {
    if (side === 'before') setSelection({ beforeId: id, afterId: id === afterId ? beforeId : afterId, manual: true });
    else setSelection({ beforeId, afterId: id, manual: true });
  }

  function closePanel() {
    setPanelOpen(false);
    panelButton.current?.focus();
  }

  function importPhotos(files: File[], message = '') {
    // A folder scan or native picker can finish after the user has left this page.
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
      const result = await pickLocalFolder(() => setPickerProgress('하위 폴더에서 사진을 찾는 중'));
      if (result) importResult(result, '선택한 폴더와 하위 폴더에서 사진을 찾지 못했습니다.');
    } catch (error) {
      if (error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'NotSupportedError')) {
        setLocalFolderBlocked(true);
        importPhotos([], '이 창에서는 로컬 폴더 열기를 사용할 수 없습니다. 폴더를 끌어다 놓거나 메뉴에서 폴더 선택을 다시 눌러 주세요.');
      } else {
        importPhotos([], '폴더를 읽을 수 없습니다. 사진을 직접 선택하거나 폴더를 끌어다 놓으세요.');
      }
    } finally {
      choosing.current = false;
      setPickerProgress('');
    }
  }

  async function choosePhotos() {
    if (choosing.current) return;
    choosing.current = true;
    try {
      const result = await pickDesktopPhotos((read, total) => setPickerProgress(`사진 가져오는 중 · ${read} / ${total}`));
      if (!result) return;
      importResult(result, '선택한 항목에서 사진을 찾지 못했습니다.');
    } catch {
      importPhotos([], '선택한 항목을 열 수 없습니다. 사진 또는 폴더를 다시 선택하세요.');
    } finally {
      choosing.current = false;
      setPickerProgress('');
    }
  }

  const picker = (initial = false) => <ImportButton initial={initial} triggerRef={importButton}
    onPick={hasDesktopPicker() ? choosePhotos : undefined}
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
    <header className="toolbar" data-titlebar={titlebar} aria-label="사진 도구">
      {before && <>
        <span className="library-total">사진 {photos.length.toLocaleString('ko-KR')}장</span>
        <div className="toolbar-actions">
          {picker()}
          <button type="button" className="icon-button panel-toggle" ref={panelButton}
            title={panelOpen ? '사진 목록 닫기' : '사진 목록 열기'} aria-label={panelOpen ? '사진 목록 닫기' : '사진 목록 열기'}
            aria-expanded={panelOpen} aria-controls="photo-library" onClick={() => setPanelOpen(open => !open)}>
            <PanelRight size={18} /></button>
        </div>
      </>}
    </header>

    {before ? <div className="split" data-panel-open={panelOpen}>
      <div className="editor" inert={compactLayout && panelOpen}>
        {after ? <ComparisonView before={before} after={after} /> :
          <section className="single-stage" aria-label="개별 사진 미리보기">
            <div className="single-image"><img src={before.url} alt={before.name} draggable={false} /></div>
            <h2>개별 사진</h2>
            <p>{photos.length > 1 ? '아래에서 비교할 후 사진을 선택하세요.' : '비교할 사진을 한 장 더 추가하세요.'}</p>
          </section>}
        <PairPicker photos={photos} group={group} before={before} after={after} onPick={pickPhoto}
          onSwap={() => setSelection({ beforeId: afterId, afterId: beforeId, manual: true })} />
      </div>
      <button type="button" className="panel-backdrop" tabIndex={-1} inert={!panelOpen}
        aria-label="사진 목록 닫기" onClick={closePanel} />
      <div className="library-rail" inert={!panelOpen}>
        <PhotoLibraryPanel closeButtonRef={panelCloseButton} groups={groups} activeGroup={group} beforeId={beforeId} afterId={afterId}
          onGroup={pickGroup} onAfter={id => { pickPhoto('after', id); if (compactLayout) closePanel(); }}
          onRemove={id => { manualPairs.current.delete(id); removePhoto(id); }} onClose={closePanel} />
      </div>
    </div> : <section className="start">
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
