export interface User {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  hasPin: boolean;
}

export interface AuthStatusResponse {
  gatePassed: boolean;
  users?: PublicUser[];
  currentUser?: User | null;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
}

export interface Location {
  id: string;
  name: string;
  parentId: string | null;
  icon: string;
  sortOrder: number;
  path?: string; // e.g. "厨房 / 冰箱 / 冷冻室上层"
  children?: Location[];
}

export type ItemStatus = 'ACTIVE' | 'DEPLETED';

export interface Item {
  id: string;
  name: string;
  categoryId: string;
  categoryName?: string;
  categoryIcon?: string;
  categoryColor?: string;
  locationId: string;
  locationName?: string;
  locationPath?: string;
  quantity: number;
  unit: string;
  images: string[]; // URLs or file paths
  productionDate: string | null;
  expiryDate: string | null;
  paoDays?: number | null; // Period after opening in days (e.g. 3, 30, 180)
  openedAt?: string | null; // Date when item was opened (e.g. '2026-08-19')
  effectiveExpiryDate?: string | null; // Min(expiryDate, openedAt + paoDays)
  price: number | null;
  notes: string | null;
  status: ItemStatus;
  createdBy: string;
  creatorName?: string;
  createdAt: string;
  updatedAt: string;
}

export type StockLogType = 'INBOUND' | 'CONSUME' | 'DISCARD' | 'TRANSFER' | 'ADJUST' | 'RESTOCK';

export interface StockLog {
  id: string;
  itemId: string;
  itemName: string;
  type: StockLogType;
  changeQuantity: number;
  remainingQuantity: number;
  reason: string | null;
  userId: string;
  userName: string;
  createdAt: string;
}

export type ExpiryStatus = 'expired' | 'critical' | 'warning' | 'normal' | 'none';

// 纯领域结果;label/样式等表现层映射见 components/ExpiryBadge.tsx
export interface ExpiryStatusInfo {
  status: ExpiryStatus;
  daysRemaining: number | null;
  isPaoTriggered: boolean;
}

export interface PhotoSuggestion {
  name: string | null;
  category: { id: string; name: string } | null;
  expiry: { date: string; text: string } | null;
}
