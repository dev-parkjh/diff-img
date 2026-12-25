interface Item { id: string }

export interface LibraryRow<T extends Item> {
  group: T[];
  members: T[];
}

// The original group is the selection identity. Only the display order changes.
export function libraryRows<T extends Item>(groups: T[][], order: string[]): LibraryRow<T>[] {
  if (!order.length) return groups.map(group => ({ group, members: group }));
  const positions = new Map(order.map((id, index) => [id, index]));
  const rank = (photo: T) => positions.get(photo.id) ?? order.length;
  return groups.map(group => ({
    group, members: group.slice().sort((a, b) => rank(a) - rank(b)),
  })).sort((a, b) => rank(a.members[0]) - rank(b.members[0]));
}

export interface ListMove {
  groupId?: string;
  from: string;
  to: string;
}

export function reorderLibrary<T extends Item>(rows: LibraryRow<T>[], { groupId, from, to }: ListMove) {
  const groups = rows.filter(row => row.group.length > 1);
  const groupIndex = groups.findIndex(row => row.group[0].id === groupId);
  if (groupId !== undefined && groupIndex === -1) return;
  const ids = groupId === undefined
    ? groups.map(row => row.group[0].id)
    : groups[groupIndex].members.map(photo => photo.id);
  const start = ids.indexOf(from);
  const end = ids.indexOf(to);
  if (start === -1 || end === -1 || start === end) return;

  const ordered = groups.map(row => row.members.map(photo => photo.id));
  function move<U>(items: U[]) {
    const [item] = items.splice(start, 1);
    items.splice(end, 0, item);
  }
  if (groupId === undefined) move(ordered);
  else move(ordered[groupIndex]);
  // Keep the group's position even if its first photo is removed during a later import.
  return ordered.flat();
}
