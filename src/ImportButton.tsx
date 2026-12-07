import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { FolderOpen, Images, Plus } from 'lucide-react';

interface Props {
  initial?: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onPick?: () => void;
  usesBrowserFolderInput: boolean;
  onFiles: () => void;
  onFolder: () => void;
}

export function ImportButton({ initial = false, triggerRef, onPick, usesBrowserFolderInput, onFiles, onFolder }: Props) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const optionsId = useId();
  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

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
    <button ref={triggerRef} type="button" className={initial ? 'button outline folder-button' : 'button outline'}
      aria-expanded={onPick ? undefined : expanded} aria-controls={expanded ? optionsId : undefined}
      title="사진 또는 폴더 가져오기" onClick={onPick ?? (() => setExpanded(open => !open))}>
      {initial ? <FolderOpen size={18} /> : <Plus size={16} />}{initial ? '사진·폴더 선택' : '추가'}
    </button>
    {expanded && <div id={optionsId} className="import-options" role="group" aria-label="가져올 항목">
      <button type="button" autoFocus onClick={() => choose(onFiles)}><Images size={15} />사진 선택…</button>
      <button type="button" aria-describedby={usesBrowserFolderInput ? optionsId + '-folder-help' : undefined}
        onClick={() => choose(onFolder)}><FolderOpen size={15} />{usesBrowserFolderInput ? '폴더 선택…' : '로컬 폴더 열기…'}</button>
      {usesBrowserFolderInput && <p id={optionsId + '-folder-help'} className="folder-help">
        브라우저가 ‘업로드’라고 표시할 수 있습니다. 선택한 사진은 이 기기에서만 읽습니다.
      </p>}
    </div>}
  </div>;
}
