import { useId, useState, type ReactNode, type Ref } from 'react';
import { ChevronRight, Minus, X } from 'lucide-react';
import type { LibraryPhoto } from './usePhotoLibrary';
import './libraryGroups.css';

interface Props {
  closeButtonRef?: Ref<HTMLButtonElement>;
  groups: LibraryPhoto[][];
  activeGroup: LibraryPhoto[];
  beforeId?: string;
  afterId?: string;
  onGroup: (group: LibraryPhoto[], memberId?: string) => void;
  onAfter: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

function PhotoGroup({ group, number, selected, onSelect, children }: {
  group: LibraryPhoto[];
  number: number;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const listId = useId();
  const [openOverride, setOpenOverride] = useState<boolean>();
  const expanded = openOverride ?? selected;
  const label = `유사 그룹 ${number}, 사진 ${group.length}장`;
  const toggleLabel = expanded ? '접기' : '펼치기';

  function selectGroup() {
    if (selected) {
      setOpenOverride(!expanded);
    } else {
      setOpenOverride(true);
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
        <span className="group-name">그룹 {number}<small>{group.length}장</small></span>
      </button>
      <button type="button" className="group-disclosure" aria-label={`그룹 ${number} 사진 목록 ${toggleLabel}`}
        aria-controls={listId} aria-expanded={expanded} onClick={() => setOpenOverride(!expanded)}>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>
    <div className="group-collapse" id={listId} data-expanded={expanded} inert={!expanded}>
      <div className="group-collapse-clip"><ul className="member-list">{children}</ul></div>
    </div>
  </div>;
}

export function PhotoLibraryPanel({ closeButtonRef, groups, activeGroup, beforeId, afterId, onGroup, onAfter, onRemove, onClose }: Props) {
  const matches = groups.filter(group => group.length > 1);
  const singles = groups.filter(group => group.length === 1);

  function memberRow(photo: LibraryPhoto, group: LibraryPhoto[]) {
    const role = photo.id === beforeId ? '전' : photo.id === afterId ? '후' : '';
    const selectedGroup = group === activeGroup;
    const action = group.length === 1 ? '사진 열기' : !selectedGroup ? '이 그룹에서 비교하기'
      : photo.id === beforeId ? '현재 전 사진' : '후 사진으로 선택';
    function choosePhoto() {
      if (!selectedGroup || group.length === 1) onGroup(group, photo.id);
      else if (photo.id !== beforeId) onAfter(photo.id);
    }
    return <li className="member-row" key={photo.id}>
      <button type="button" className="member-photo" data-selected={!!role} aria-current={role ? 'true' : undefined}
        aria-label={photo.name + ', ' + action} title={action + ' · ' + photo.name} onClick={choosePhoto}>
        <img src={photo.thumbnailUrl} alt="" loading="lazy" draggable={false} />
        <span className="member-text"><span className="filename">{photo.name}</span>
          <small>{photo.width} × {photo.height}</small></span>
        {role && <span className="role-tag">{role}</span>}
      </button>
      <button type="button" className="icon-button remove-photo" aria-label={photo.name + ' 목록에서 제거'}
        title="목록에서 제거" onClick={() => onRemove(photo.id)}><Minus size={15} /></button>
    </li>;
  }

  return <aside id="photo-library" className="library-panel" aria-labelledby="library-title">
    <div className="panel-heading"><h2 id="library-title">사진 목록</h2>
      <button type="button" ref={closeButtonRef} className="icon-button" aria-label="사진 목록 닫기" onClick={onClose}><X size={16} /></button></div>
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
