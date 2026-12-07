import { ArrowLeftRight, ChevronDown, Image as ImageIcon } from 'lucide-react';
import type { LibraryPhoto } from './usePhotoLibrary';

interface Props {
  photos: readonly LibraryPhoto[];
  group: readonly LibraryPhoto[];
  before: LibraryPhoto;
  after?: LibraryPhoto;
  onPick: (side: 'before' | 'after', id: string) => void;
  onSwap: () => void;
}

export function PairPicker({ photos, group, before, after, onPick, onSwap }: Props) {
  const members = new Set(group.map(photo => photo.id));
  const outside = photos.filter(photo => !members.has(photo.id));
  function picker(side: 'before' | 'after', photo?: LibraryPhoto) {
    const label = side === 'before' ? '전' : '후';
    const options = (items: readonly LibraryPhoto[]) =>
      items.map(item => <option key={item.id} value={item.id} disabled={side === 'after' && item.id === before.id}>{item.name}</option>);
    return <label className="photo-picker" title={photo?.name}>
      <span className="picker-thumb">{photo ? <img src={photo.thumbnailUrl} alt="" /> : <ImageIcon size={18} />}</span>
      <span className="picker-copy"><span className="picker-label">비교 {label}</span>
        <span className="filename">{photo?.name ?? '사진 선택'}</span></span>
      <ChevronDown size={14} />
      <select aria-label={`비교 ${label} 사진`} value={photo?.id ?? ''} disabled={side === 'after' && photos.length < 2}
        onChange={event => onPick(side, event.currentTarget.value)}>
        {!photo && <option value="" disabled>사진 선택</option>}
        <optgroup label="현재 그룹">{options(group)}</optgroup>
        {outside.length > 0 && <optgroup label="다른 사진">{options(outside)}</optgroup>}
      </select>
    </label>;
  }

  return <div className="pair-picker-bar" role="group" aria-label="전후 사진 선택">
    {picker('before', before)}
    <button type="button" className="icon-button swap-button" disabled={!after} onClick={onSwap}
      title="전후 바꾸기" aria-label="전후 바꾸기"><ArrowLeftRight size={17} /></button>
    {picker('after', after)}
  </div>;
}
