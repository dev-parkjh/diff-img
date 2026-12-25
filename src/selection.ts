interface NamedPhoto {
  id: string;
  name: string;
  relativePath?: string;
  lastModified?: number;
}

export interface PairSelection {
  beforeId?: string;
  afterId?: string;
}

export type PhotoSide = 'before' | 'after';

const naturalOrder = new Intl.Collator('ko', { numeric: true });
const direction = /(?:(?:수정|보정|편집|리터치|작업)[\s._-]*(?:전|후)|(?<![가-힣])(?:전|후|비포|애프터|에프터))(?=$|[^가-힣]|사진(?![가-힣]))|(?<![a-z])(?:before|after)(?![a-z])/g;
const stageWord = /무보정|미보정|원본|오리지널|(?:보정|수정|편집|최종)(?:본|됨)|(?:보정|수정|편집|리터치|최종)(?![가-힣])|(?<![a-z])(?:originals?|orig|raw|unedited|unretouched|edit(?:ed|s)?|retouch(?:ed)?|finals?)(?![a-z])/g;
const revision = /(?:^|[\s._-])(?:v(?:er(?:sion)?)?|rev)[\s._-]*(\d+)$/;
const numberedEdit = /(?:보정(?:본)?|수정본|편집본|(?<![a-z])(?:edit(?:ed)?|retouch(?:ed)?|final))[\s._-]*(\d+)$/;
const roiExport = /-보정(?:-\d+)?$/;
const iphoneEdit = /^img_e(?=\d{4,}(?:$|[^\d]))/i;
const groupNameSuffix = new RegExp(String.raw`(?:${revision.source}|${numberedEdit.source}|(?:${direction.source}|${stageWord.source})(?:[\s._-]+\d+)?)$`, 'i');

function photoStem(name: string) {
  return name.replace(/\.[^.]+$/, '');
}

export function photoGroupName(photos: readonly Pick<NamedPhoto, 'name'>[]) {
  if (photos.length < 2) return undefined;

  const stems = photos.map(photo => photoStem(photo.name).normalize('NFC').trim());
  const shortest = stems.reduce((shortest, stem) => stem.length < shortest.length ? stem : shortest);
  const shared = shortest.toLowerCase();
  const hasName = /[\p{L}\p{N}]/u;
  function sharesStem(suffixStart: RegExp) {
    return hasName.test(shared) && stems.every(stem => {
      const normalized = stem.toLowerCase();
      return normalized === shared || (normalized.startsWith(shared) && suffixStart.test(normalized.slice(shared.length)));
    });
  }
  if (sharesStem(/^[\s._-]/)) return shortest;

  const bases = stems.map(stem => {
    let base = stem.replace(iphoneEdit, match => match.slice(0, -1)).replace(/[\s._-]+$/, '');
    while (groupNameSuffix.test(base)) {
      base = base.replace(groupNameSuffix, '').replace(/[\s._-]+$/, '');
    }
    return base;
  });
  function commonName(names: string[]) {
    const first = names[0];
    return hasName.test(first) && names.every(name => name.toLowerCase() === first.toLowerCase()) ? first : undefined;
  }

  const knownName = commonName(bases);
  if (knownName) return knownName;

  // A letter can follow the original directly, but a digit may extend the shot number.
  if (sharesStem(/^[\p{L}\s._-]/u)) return shortest;
  // With only suffixed copies (1484좌, 1484우), keep the entire number in each name.
  return commonName(bases.map(name => name.replace(/(\p{Nd})\p{L}[\p{L}\p{M}]*$/u, '$1')));
}

function normalize(name: string) {
  return name.normalize('NFKC').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
}

function namedStage(label: string) {
  // Explicit direction wins in names like "수정본_수정 전" or "before-edit".
  const side = label.match(direction)?.at(-1);
  if (side) return side.endsWith('전') || side === '비포' || side === 'before' ? 0 : 2;
  const word = label.match(stageWord)?.at(-1);
  if (!word) return undefined;
  if (/^(?:무보정|미보정|원본|오리지널|originals?|orig|raw|unedited|unretouched)$/.test(word)) return 0;
  return /^(?:최종|final)/.test(word) ? 3 : 2;
}

function folderStage(relativePath: string) {
  const parents = relativePath.split(/[/\\]/).slice(0, -1).reverse();
  for (const parent of parents) {
    const label = normalize(parent);
    // Use role directories such as "02_수정 후", not a project titled "Final Fantasy".
    const otherWords = label.replace(direction, '').replace(stageWord, '').replace(/사진|파일|photos?|images?/g, '');
    if (/[\p{L}]/u.test(otherWords)) continue;
    const words = label.match(direction) ?? label.match(stageWord) ?? [];
    if (new Set(words.map(word => namedStage(word) === 0)).size === 1) return namedStage(label);
  }
}

function describe<T extends NamedPhoto>(photo: T) {
  const stem = normalize(photoStem(photo.name));
  const version = stem.match(revision) ?? stem.match(numberedEdit);
  const directoryStage = folderStage(photo.relativePath ?? '');
  const stage = namedStage(stem) ?? directoryStage
    ?? (version || iphoneEdit.test(stem) ? 2 : 1);
  const family = stem.replace(iphoneEdit, 'img_').replace(revision, '').replace(numberedEdit, '').replace(direction, '').replace(stageWord, '')
    .replace(/[\s\p{P}]+/gu, '');
  return { photo, stem, stage, directoryStage, version: Number(version?.[1] ?? 0), family };
}

function inferPair<T extends NamedPhoto>(photos: readonly T[], keptBefore?: T, keptAfter?: T) {
  if (keptBefore && keptAfter && keptBefore.id !== keptAfter.id) return { before: keptBefore, after: keptAfter };
  const ranked = photos.map(describe);
  const byStem = new Map(ranked.map(item => [item.stem, item]));
  // A shared filename (even "최종본.jpg") cannot distinguish copies in different role directories.
  const copies = new Set(ranked.filter(item => item.directoryStage !== byStem.get(item.stem)?.directoryStage)
    .map(item => item.stem));
  for (const item of ranked) {
    if (copies.has(item.stem)) item.stage = item.directoryStage ?? 1;
  }
  // ROI Retouch appends "-보정", even when the source filename already says "수정 전".
  for (const item of ranked) {
    const source = item.stem.replace(roiExport, '');
    const parent = byStem.get(source);
    if (source !== item.stem && parent) {
      item.stage = Math.max(item.stage, parent.stage, 2);
      item.version = Math.max(item.version, 1);
    }
  }
  // A missing date has no chronological meaning. Use a consistent order for legacy records.
  const useDates = photos.every(photo => Number.isFinite(photo.lastModified));
  ranked.sort((left, right) => left.stage - right.stage || left.version - right.version
    || (useDates ? left.photo.lastModified! - right.photo.lastModified! : 0)
    || naturalOrder.compare(left.photo.name, right.photo.name)
    || naturalOrder.compare(left.photo.relativePath ?? '', right.photo.relativePath ?? '')
    || naturalOrder.compare(left.photo.id, right.photo.id));

  if (keptBefore || keptAfter) {
    const anchor = (keptBefore ?? keptAfter)!;
    const family = describe(anchor).family;
    const candidates = ranked.filter(item => item.photo.id !== anchor.id);
    if (keptBefore) candidates.reverse();
    const mate = (candidates.find(item => family && item.family === family) ?? candidates[0])?.photo;
    return keptBefore ? { before: anchor, after: mate } : { before: mate ?? anchor, after: mate && anchor };
  }

  // A burst can contain multiple camera frames. Prefer a source and its named derivative.
  const lastByFamily = new Map(ranked.map(item => [item.family, item]));
  for (const item of ranked) {
    if (ranked[0].stage === 0 && item.stage > 0) break;
    const last = lastByFamily.get(item.family);
    if (item.family && last && (last.stage > item.stage || last.version > item.version)) {
      return { before: item.photo, after: last.photo };
    }
  }
  return { before: ranked[0]?.photo, after: ranked.length > 1 ? ranked.at(-1)?.photo : undefined };
}

function pairWithinGroup<T extends NamedPhoto>(group: readonly T[], saved?: PairSelection) {
  const before = saved && group.find(photo => photo.id === saved.beforeId);
  const after = saved && group.find(photo => photo.id === saved.afterId);
  return inferPair(group, before, after);
}

export function defaultPair(photos: readonly NamedPhoto[], saved?: PairSelection): PairSelection {
  const { before, after } = pairWithinGroup(photos, saved);
  return { beforeId: before?.id, afterId: after?.id };
}

export function selectPhoto(group: readonly NamedPhoto[], pair: PairSelection, side: PhotoSide, id: string): PairSelection {
  const current = defaultPair(group, pair);
  if (group.length < 2 || !group.some(photo => photo.id === id)) return current;
  const { beforeId, afterId } = current;
  if ((side === 'before' && id === afterId) || (side === 'after' && id === beforeId)) {
    return { beforeId: afterId, afterId: beforeId };
  }
  return side === 'before' ? { beforeId: id, afterId } : { beforeId, afterId: id };
}

export function resolveSelection<T extends NamedPhoto>(groups: readonly T[][], selection: PairSelection, inferWithinGroup = false) {
  // A regroup can split a previously valid pair. Choose one group before restoring either side.
  const group = groups.find(group => group.some(photo => photo.id === selection.beforeId))
    ?? groups.find(group => group.some(photo => photo.id === selection.afterId))
    ?? groups.find(group => group.length > 1) ?? groups[0] ?? [];
  return { group, ...pairWithinGroup(group, inferWithinGroup ? undefined : selection) };
}
