-- Default Categories
INSERT OR IGNORE INTO categories (id, name, icon, color, sort_order) VALUES
  ('cat_food', '食品生鲜', '🍎', '#ef4444', 1),
  ('cat_snack', '零食饮料', '🥤', '#f97316', 2),
  ('cat_med', '药品保健', '💊', '#06b6d4', 3),
  ('cat_daily', '洗护日化', '🧴', '#3b82f6', 4),
  ('cat_kitchen', '家居厨卫', '🧼', '#10b981', 5),
  ('cat_baby', '母婴儿童', '🍼', '#ec4899', 6),
  ('cat_digital', '数码电器', '🔌', '#8b5cf6', 7),
  ('cat_tool', '工具杂物', '🧰', '#64748b', 8),
  ('cat_clothes', '衣物鞋帽', '👕', '#a855f7', 9),
  ('cat_doc', '证件票据', '📑', '#eab308', 10);

-- Default Root Locations
INSERT OR IGNORE INTO locations (id, name, parent_id, icon, sort_order) VALUES
  ('loc_kitchen', '厨房', NULL, '🍳', 1),
  ('loc_living', '客厅', NULL, '🛋️', 2),
  ('loc_master_bedroom', '主卧', NULL, '🛏️', 3),
  ('loc_bathroom', '卫生间', NULL, '🚿', 4),
  ('loc_balcony', '阳台/储藏室', NULL, '🪴', 5);

-- Default Sub-Locations
INSERT OR IGNORE INTO locations (id, name, parent_id, icon, sort_order) VALUES
  ('loc_fridge_cold', '冰箱冷藏层', 'loc_kitchen', '🧊', 1),
  ('loc_fridge_freeze', '冰箱冷冻层', 'loc_kitchen', '❄️', 2),
  ('loc_kitchen_cabinet', '橱柜/调料架', 'loc_kitchen', '🧂', 3),
  ('loc_living_tv', '电视柜抽屉', 'loc_living', '📺', 1),
  ('loc_living_table', '茶几收纳盒', 'loc_living', '☕', 2),
  ('loc_living_shoes', '玄关鞋柜', 'loc_living', '👟', 3),
  ('loc_bedroom_closet', '主卧大衣柜', 'loc_master_bedroom', '👗', 1),
  ('loc_bedroom_side', '床头柜', 'loc_master_bedroom', '🕯️', 2),
  ('loc_bath_mirror', '镜柜', 'loc_bathroom', '🪞', 1),
  ('loc_bath_cabinet', '洗漱台下柜', 'loc_bathroom', '🧴', 2),
  ('loc_tools_box', '五金工具箱', 'loc_balcony', '🔨', 1);

-- Default Active Members
INSERT OR IGNORE INTO users (id, username, display_name, pin, avatar, created_at) VALUES
  ('dad', 'dad', '爸爸', '1234', '👨', '2026-01-01T00:00:00.000Z'),
  ('mom', 'mom', '妈妈', '1234', '👩', '2026-01-01T00:00:00.000Z'),
  ('kid', 'kid', '宝贝', '1234', '🧒', '2026-01-01T00:00:00.000Z');
