import { Location } from '@/types';

/**
 * 存放位置 (Location) 层级纯领域逻辑（浏览器与 D1 服务端共用，零服务端依赖）。
 * 收敛环路安全的路径计算、扁平数组转树与后代位置查找，消除前后端重复请求与各自遍历。
 */

export function withLocationPaths<T extends Pick<Location, 'id' | 'name' | 'parentId'>>(
  rows: T[]
): (T & { path: string })[] {
  const byId = new Map<string, T>();
  for (const row of rows) {
    byId.set(row.id, row);
  }

  return rows.map((row) => {
    const segments: string[] = [row.name];
    const visited = new Set<string>([row.id]);
    let curr = row;
    while (curr.parentId && byId.has(curr.parentId) && !visited.has(curr.parentId)) {
      curr = byId.get(curr.parentId)!;
      visited.add(curr.id);
      segments.unshift(curr.name);
    }
    return { ...row, path: segments.join(' / ') };
  });
}

export function buildLocationTree(locations: Location[]): Location[] {
  const nodeMap = new Map<string, Location>();
  for (const loc of locations) {
    nodeMap.set(loc.id, { ...loc, children: [] });
  }

  const rawParent = new Map<string, string | null>();
  for (const loc of locations) {
    rawParent.set(
      loc.id,
      loc.parentId && nodeMap.has(loc.parentId) ? loc.parentId : null
    );
  }

  const decidedParent = new Map<string, string | null>();

  function wouldCreateCycle(childId: string, candidateParentId: string): boolean {
    const seen = new Set<string>();
    let curr: string | null = candidateParentId;
    while (curr !== null) {
      if (curr === childId) return true;
      if (seen.has(curr)) return false;
      seen.add(curr);
      curr = decidedParent.has(curr)
        ? (decidedParent.get(curr) ?? null)
        : (rawParent.get(curr) ?? null);
    }
    return false;
  }

  const roots: Location[] = [];
  for (const loc of locations) {
    const node = nodeMap.get(loc.id)!;
    const candidateParentId = rawParent.get(loc.id) ?? null;

    if (candidateParentId && !wouldCreateCycle(loc.id, candidateParentId)) {
      const parent = nodeMap.get(candidateParentId)!;
      parent.children!.push(node);
      decidedParent.set(loc.id, candidateParentId);
    } else {
      roots.push(node);
      decidedParent.set(loc.id, null);
    }
  }

  return roots;
}

export function getLocationDescendantIds(
  locations: Pick<Location, 'id' | 'parentId'>[],
  rootId: string
): string[] {
  const visited = new Set<string>([rootId]);
  const queue = [rootId];

  while (queue.length > 0) {
    const parentId = queue.shift()!;
    for (const loc of locations) {
      if (loc.parentId === parentId && !visited.has(loc.id)) {
        visited.add(loc.id);
        queue.push(loc.id);
      }
    }
  }

  return Array.from(visited);
}
