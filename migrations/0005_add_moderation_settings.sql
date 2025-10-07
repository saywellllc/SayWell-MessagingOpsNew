
CREATE TABLE IF NOT EXISTS "moderation_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"parent_phone" text NOT NULL,
	"focus_children_only" boolean DEFAULT false NOT NULL,
	"allow_personal_relationship" boolean DEFAULT true NOT NULL,
	"profanity_setting" text DEFAULT 'dont-allow' NOT NULL,
	"profanity_strictness" text DEFAULT 'avoid-all' NOT NULL,
	"kindness_setting" text DEFAULT 'nice' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);

-- Create unique index on parent_phone to ensure one settings row per user
CREATE UNIQUE INDEX IF NOT EXISTS "moderation_settings_parent_phone_idx" ON "moderation_settings" ("parent_phone");
