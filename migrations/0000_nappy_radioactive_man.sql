CREATE TABLE "admin_users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "admin_users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "blocked_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"blocked_date" text NOT NULL,
	"attempted_message" text NOT NULL,
	"moderation_type" text NOT NULL,
	"suggested_rewrite" text,
	"was_accepted" boolean DEFAULT false,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "lawyer_otps" (
	"id" serial PRIMARY KEY NOT NULL,
	"phone_number" text NOT NULL,
	"otp_code" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"is_used" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lawyers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"cell_phone" text NOT NULL,
	"alternate_phone" text,
	"sms_acknowledged" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "lawyers_cell_phone_unique" UNIQUE("cell_phone")
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"relationship_id" integer NOT NULL,
	"sender_id" integer,
	"receiver_id" integer,
	"from_phone" text NOT NULL,
	"to_phone" text NOT NULL,
	"original_message" text,
	"processed_message" text,
	"moderation_action" text,
	"twilio_sid" text,
	"status" text DEFAULT 'queued',
	"error_code" text,
	"error_message" text,
	"timestamp_eastern" timestamp,
	"status_updated_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "pending_approvals" (
	"id" serial PRIMARY KEY NOT NULL,
	"relationship_id" integer NOT NULL,
	"message_id" integer,
	"from_phone" text NOT NULL,
	"to_phone" text NOT NULL,
	"original_message" text NOT NULL,
	"suggested_rewrite" text NOT NULL,
	"moderation_reason" text NOT NULL,
	"approval_token" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"expires_at" timestamp NOT NULL,
	"approved_at" timestamp,
	"sent_at" timestamp,
	CONSTRAINT "pending_approvals_approval_token_unique" UNIQUE("approval_token")
);
--> statement-breakpoint
CREATE TABLE "proxy_numbers" (
	"id" serial PRIMARY KEY NOT NULL,
	"phone_number" text NOT NULL,
	"is_production" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "proxy_numbers_phone_number_unique" UNIQUE("phone_number")
);
--> statement-breakpoint
CREATE TABLE "relationships" (
	"id" serial PRIMARY KEY NOT NULL,
	"parent_a_phone" text NOT NULL,
	"parent_b_phone" text NOT NULL,
	"proxy_number" text NOT NULL,
	"is_talkback_mode" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now(),
	"ended_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "session" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" json NOT NULL,
	"expire" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"details" text,
	"admin_user_id" integer,
	"logged_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "user_blocked_topics" (
	"id" serial PRIMARY KEY NOT NULL,
	"parent_phone" text NOT NULL,
	"topic_name" text NOT NULL,
	"topic_description" text,
	"severity" text DEFAULT 'medium' NOT NULL,
	"added_at" timestamp DEFAULT now(),
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_children" (
	"id" serial PRIMARY KEY NOT NULL,
	"parent_phone" text NOT NULL,
	"child_name" text NOT NULL,
	"child_age" integer,
	"added_at" timestamp DEFAULT now(),
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_otps" (
	"id" serial PRIMARY KEY NOT NULL,
	"phone_number" text NOT NULL,
	"otp_code" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"is_used" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"phone_number" text NOT NULL,
	"accepts_media_content" boolean DEFAULT true NOT NULL,
	"display_name" text,
	"attorney_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "user_profiles_phone_number_unique" UNIQUE("phone_number")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"phone_number" text NOT NULL,
	"relationship_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true
);
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_relationship_id_relationships_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_approvals" ADD CONSTRAINT "pending_approvals_relationship_id_relationships_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_approvals" ADD CONSTRAINT "pending_approvals_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_logs" ADD CONSTRAINT "system_logs_admin_user_id_admin_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_attorney_id_lawyers_id_fk" FOREIGN KEY ("attorney_id") REFERENCES "public"."lawyers"("id") ON DELETE no action ON UPDATE no action;