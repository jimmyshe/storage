import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  icon: text('icon').notNull().default('🏷️'),
  color: text('color').notNull().default('#16a34a'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const locations = sqliteTable('locations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  parentId: text('parent_id'),
  icon: text('icon').notNull().default('📍'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const items = sqliteTable(
  'items',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    locationId: text('location_id')
      .notNull()
      .references(() => locations.id),
    quantity: real('quantity').notNull().default(1),
    unit: text('unit').notNull().default('件'),
    images: text('images').notNull().default('[]'),
    productionDate: text('production_date'),
    expiryDate: text('expiry_date'),
    paoDays: integer('pao_days'),
    openedAt: text('opened_at'),
    price: real('price'),
    notes: text('notes'),
    status: text('status').notNull().default('ACTIVE'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    categoryIdx: index('idx_items_category').on(table.categoryId),
    locationIdx: index('idx_items_location').on(table.locationId),
    expiryIdx: index('idx_items_expiry').on(table.expiryDate),
    statusIdx: index('idx_items_status').on(table.status),
  })
);

export const stockLogs = sqliteTable(
  'stock_logs',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id').notNull(),
    itemName: text('item_name').notNull(),
    type: text('type').notNull(),
    changeQuantity: real('change_quantity').notNull(),
    remainingQuantity: real('remaining_quantity').notNull(),
    reason: text('reason'),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => ({
    itemIdx: index('idx_logs_item').on(table.itemId),
    createdIdx: index('idx_logs_created').on(table.createdAt),
  })
);

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  displayName: text('display_name').notNull(),
  pin: text('pin'),
  avatar: text('avatar').notNull().default('👤'),
  createdAt: text('created_at').notNull(),
});

export const authRateLimits = sqliteTable('auth_rate_limits', {
  key: text('key').primaryKey(),
  failCount: integer('fail_count').notNull().default(0),
  lockedUntil: text('locked_until'),
  updatedAt: text('updated_at').notNull(),
});
