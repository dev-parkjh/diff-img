import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { FolderOpen, Images, Plus } from 'lucide-react';

interface Props {
  initial?: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  usesBrowserFolderInput: boolean;
  onFiles: () => void;
  onFolder: () => void;
}

export function ImportButton({ initial = false, triggerRef, usesBrowserFolderInput, onFiles, onFolder }: Props) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const optionsId = useId();
  const helpId = usesBrowserFolderInput ? optionsId + '-folder-help' : undefined;
  const folderHelp = helpId && <p id={helpId} className="folder-help">
    ‘업로드’ 확인창이 표시돼도 사진은 이 기기에서만 열립니다.
  </p>;

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

  if (initial) return <>
    <div className="start-buttons" role="group" aria-label="사진 가져오기">
      <button ref={triggerRef} type="button" className="button outline" onClick={onFiles}>
        <Images size={18} aria-hidden="true" />사진 선택
      </button>
      <button type="button" className="button outline" aria-describedby={helpId} onClick={onFolder}>
        <FolderOpen size={18} aria-hidden="true" />폴더 선택
      </button>
    </div>
    {folderHelp}
  </>;

  function choose(open: () => void) {
    setExpanded(false);
    triggerRef.current?.focus({ preventScroll: true });
    open();
  }

  return <div ref={root} className="import-control"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false); }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !expanded) return;
      event.preventDefault();
      event.stopPropagation();
      setExpanded(false);
      triggerRef.current?.focus({ preventScroll: true });
    }}>
    <button ref={triggerRef} type="button" className="button outline"
      aria-expanded={expanded} aria-controls={expanded ? optionsId : undefined}
      title="사진 또는 폴더 가져오기" onClick={() => setExpanded(open => !open)}>
      <Plus size={16} />추가
    </button>
    {expanded && <div id={optionsId} className="import-options" role="group" aria-label="가져올 항목">
      <button type="button" autoFocus onClick={() => choose(onFiles)}><Images size={15} />사진 선택…</button>
      <button type="button" aria-describedby={helpId}
        onClick={() => choose(onFolder)}><FolderOpen size={15} />{usesBrowserFolderInput ? '폴더 선택…' : '로컬 폴더 열기…'}</button>
      {folderHelp}
    </div>}
  </div>;
}
