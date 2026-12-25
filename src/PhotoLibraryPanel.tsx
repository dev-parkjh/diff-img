import { useId, useState, type ReactNode, type Ref } from 'react';
import { ChevronRight, Minus, X } from 'lucide-react';
import { photoGroupName, type PhotoSide } from './selection';
import type { LibraryPhoto } from './usePhotoLibrary';
import './libraryGroups.css';

interface Props {
  closeButtonRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  groups: LibraryPhoto[][];
  activeGroup: LibraryPhoto[];
  beforeId?: string;
  afterId?: string;
  onGroup: (group: LibraryPhoto[], memberId?: string) => void;
  onPick: (group: LibraryPhoto[], side: PhotoSide, id: string) => void;
  onRemove: (id: string) => void;
}

function PhotoGroup({ group, number, selected, onSelect, children }: {
  group: LibraryPhoto[];
  number: number;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const listId = useId();
  const [expanded, setExpanded] = useState(true);
  const name = photoGroupName(group);
  const groupLabel = name ? `그룹 ${number} ${name}` : `그룹 ${number}`;
  const label = `유사 ${groupLabel}, 사진 ${group.length}장`;
  const toggleLabel = expanded ? '접기' : '펼치기';

  function selectGroup() {
    if (selected) {
      setExpanded(open => !open);
    } else {
      setExpanded(true);
      onSelect();
    }
  }

  return <div className="photo-group">
    <div className="photo-group-heading" data-selected={selected}>
      <button type="button" className="group-button" aria-current={selected ? 'true' : undefined}
        aria-label={`${label} ${selected ? toggleLabel : '비교하기'}`}
        aria-expanded={expanded} aria-controls={listId} onClick={selectGroup}>
        <span className="group-previews" aria-hidden="true">
          <img src={group[1].thumbnailUrl} alt="" loading="lazy" />
          <img src={group[0].thumbnailUrl} alt="" loading="lazy" />
        </span>
        <span className="group-name">
          {name ? <span className="group-title" title={name}>
            <span className="group-number" aria-hidden="true">{number}</span>
            <span className="filename">{name}</span>
          </span> : groupLabel}
          <small>{group.length}장</small>
        </span>
      </button>
      <button type="button" className="group-disclosure" aria-label={`${groupLabel} 사진 목록 ${toggleLabel}`}
        aria-controls={listId} aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>
    <div className="group-collapse" id={listId} data-expanded={expanded} inert={!expanded}>
      <div className="group-collapse-clip"><ul className="member-list">{children}</ul></div>
    </div>
  </div>;
}

export function PhotoLibraryPanel({ closeButtonRef, onClose, groups, activeGroup, beforeId, afterId, onGroup, onPick, onRemove }: Props) {
  const matches = groups.filter(group => group.length > 1);
  const singles = groups.filter(group => group.length === 1);

  function memberRow(photo: LibraryPhoto, group: LibraryPhoto[]) {
    const side = photo.id === beforeId ? 'before' : photo.id === afterId ? 'after' : undefined;
    const selectedGroup = group === activeGroup;
    const action = group.length === 1 ? '사진 열기' : !selectedGroup ? '이 그룹에서 비교하기'
      : photo.id === beforeId ? '현재 전 사진' : '후 사진으로 선택';
    const name = photo.relativePath || photo.name;

    function sideButton(value: PhotoSide) {
      const label = value === 'before' ? '전' : '후';
      const pressed = side === value;
      const hint = pressed ? `현재 비교 ${label} 사진` : side ? '전후 바꾸기' : `비교 ${label} 사진으로 선택`;
      return <button type="button" aria-pressed={pressed}
        aria-label={`비교 ${label} 사진으로 선택 · ${name}`} title={`${hint} · ${name}`}
        onClick={() => { if (!pressed) onPick(group, value, photo.id); }}>{label}</button>;
    }

    return <li className="member-row" key={photo.id}>
      <button type="button" className="member-photo" data-selected={!!side}
        aria-label={photo.name + ', ' + action} title={action + ' · ' + name} onClick={() => onGroup(group, photo.id)}>
        <img src={photo.thumbnailUrl} alt="" loading="lazy" draggable={false} />
        <span className="member-text"><span className="filename">{photo.name}</span>
          <small>{photo.width} × {photo.height}</small></span>
      </button>
      {group.length > 1 && <div className="member-sides" role="group" aria-label={`${name} 비교 위치`}>
        {sideButton('before')}
        {sideButton('after')}
      </div>}
      <button type="button" className="icon-button remove-photo" aria-label={photo.name + ' 목록에서 제거'}
        title="목록에서 제거" onClick={() => onRemove(photo.id)}><Minus size={15} /></button>
    </li>;
  }

  return <aside id="photo-library" className="library-panel" aria-labelledby="library-title">
    <div className="panel-heading">
      <h2 id="library-title">사진 목록</h2>
      <button type="button" ref={closeButtonRef} className="icon-button" aria-label="사진 목록 닫기" onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
    <div className="panel-scroll">
      {matches.length > 0 && <section className="library-section" aria-label="유사 그룹">
        <h3>유사 그룹 <span>{matches.length}</span></h3>
        {matches.map((group, index) => <PhotoGroup key={group[0].id} group={group} number={index + 1}
          selected={group === activeGroup} onSelect={() => onGroup(group)}>
          {group.map(photo => memberRow(photo, group))}
        </PhotoGroup>)}
      </section>}
      {singles.length > 0 && <section className="library-section" aria-label="개별 사진">
        <h3>개별 사진 <span>{singles.length}</span></h3>
        <ul className="member-list">{singles.map(group => memberRow(group[0], group))}</ul>
      </section>}
    </div>
  </aside>;
}
