CREATE TABLE `auth_rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`fail_count` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`icon` text DEFAULT '🏷️' NOT NULL,
	`color` text DEFAULT '#16a34a' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`category_id` text NOT NULL,
	`location_id` text NOT NULL,
	`quantity` real DEFAULT 1 NOT NULL,
	`unit` text DEFAULT '件' NOT NULL,
	`images` text DEFAULT '[]' NOT NULL,
	`production_date` text,
	`expiry_date` text,
	`pao_days` integer,
	`opened_at` text,
	`price` real,
	`notes` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_items_category` ON `items` (`category_id`);--> statement-breakpoint
CREATE INDEX `idx_items_location` ON `items` (`location_id`);--> statement-breakpoint
CREATE INDEX `idx_items_expiry` ON `items` (`expiry_date`);--> statement-breakpoint
CREATE INDEX `idx_items_status` ON `items` (`status`);--> statement-breakpoint
CREATE TABLE `locations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`parent_id` text,
	`icon` text DEFAULT '📍' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`item_name` text NOT NULL,
	`type` text NOT NULL,
	`change_quantity` real NOT NULL,
	`remaining_quantity` real NOT NULL,
	`reason` text,
	`user_id` text NOT NULL,
	`user_name` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_logs_item` ON `stock_logs` (`item_id`);--> statement-breakpoint
CREATE INDEX `idx_logs_created` ON `stock_logs` (`created_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`pin` text,
	`avatar` text DEFAULT '👤' NOT NULL,
	`created_at` text NOT NULL
);
