import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import type { PhotoSide } from './selection';
import type { LibraryPhoto } from './usePhotoLibrary';

interface Props {
  group: LibraryPhoto[];
  before: LibraryPhoto;
  after: LibraryPhoto;
  onPick: (group: LibraryPhoto[], side: PhotoSide, id: string) => void;
}

export function PairPicker({ group, before, after, onPick }: Props) {
  function picker(side: PhotoSide, photo: LibraryPhoto) {
    const label = side === 'before' ? '전' : '후';
    return <label className="photo-picker" title={photo.name}>
      <span className="picker-thumb"><img src={photo.thumbnailUrl} alt="" /></span>
      <span className="picker-copy"><span className="picker-label">비교 {label}</span>
        <span className="filename">{photo.name}</span></span>
      <ChevronDown size={14} />
      <select aria-label={`비교 ${label} 사진`} value={photo.id}
        onChange={event => onPick(group, side, event.currentTarget.value)}>
        {group.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>;
  }

  return <div className="pair-picker-bar" role="group" aria-label="전후 사진 선택">
    {picker('before', before)}
    <button type="button" className="icon-button swap-button" onClick={() => onPick(group, 'before', after.id)}
      title="전후 바꾸기" aria-label="전후 바꾸기"><ArrowLeftRight size={17} /></button>
    {picker('after', after)}
  </div>;
}
