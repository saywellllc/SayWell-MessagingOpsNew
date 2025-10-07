import { pgTable, text, serial, integer, boolean, timestamp, varchar, json } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  phoneNumber: text("phone_number").notNull(), // Encrypted phone number
  relationshipId: integer("relationship_id"), // Optional reference to relationships
  createdAt: timestamp("created_at").defaultNow().notNull(),
  isActive: boolean("is_active").default(true),
});

export const insertUserSchema = createInsertSchema(users).pick({
  phoneNumber: true,
  relationshipId: true,
  isActive: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// SMS Relationships and Communication Tables
export const relationships = pgTable('relationships', {
  id: serial('id').primaryKey(),
  parentAPhone: text('parent_a_phone').notNull(), // Encrypted
  parentBPhone: text('parent_b_phone').notNull(), // Encrypted or "TALKBACK" for TalkBack mode
  proxyNumber: text('proxy_number').notNull(),
  isTalkBackMode: boolean('is_talkback_mode').notNull().default(false),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow(),
  endedAt: timestamp('ended_at'), // For soft delete - preserves message history
});

// Actual delivered messages between participants
export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  relationshipId: integer('relationship_id').references(() => relationships.id).notNull(),
  senderId: integer('sender_id'),
  receiverId: integer('receiver_id'),
  fromPhone: text('from_phone').notNull(), // Encrypted
  toPhone: text('to_phone').notNull(), // Encrypted
  originalMessage: text('original_message'), // Encrypted
  finalMessage: text('processed_message'), // Encrypted - what was actually sent
  moderationAction: text('moderation_action'), // 'pass', 'rewrite', 'block' - nullable for existing data
  twilioMessageId: text('twilio_sid'),
  deliveryStatus: text('status').default('queued'), // queued, approved_pendingSend, sent, delivered, failed, undelivered
  errorCode: text('error_code'), // Twilio error code if delivery failed
  errorMessage: text('error_message'), // Twilio error message if delivery failed
  timestampEastern: timestamp('timestamp_eastern'),
  statusUpdatedAt: timestamp('status_updated_at'),
});

// Pending message approvals - ensures no message is sent without explicit human approval
export const pendingApprovals = pgTable('pending_approvals', {
  id: serial('id').primaryKey(),
  relationshipId: integer('relationship_id').references(() => relationships.id).notNull(),
  messageId: integer('message_id').references(() => messages.id), // Link to original message record
  fromPhone: text('from_phone').notNull(), // Encrypted
  toPhone: text('to_phone').notNull(), // Encrypted
  originalMessage: text('original_message').notNull(), // Encrypted - original message from sender
  suggestedRewrite: text('suggested_rewrite').notNull(), // Encrypted - AI-suggested rewrite (IMMUTABLE once created)
  moderationReason: text('moderation_reason').notNull(), // Why rewrite was suggested
  approvalToken: text('approval_token').notNull().unique(), // Secure token for approval link
  status: text('status').notNull().default('pending'), // 'pending', 'approved', 'rejected', 'expired', 'invalidated'
  createdAt: timestamp('created_at').defaultNow(),
  expiresAt: timestamp('expires_at').notNull(), // Auto-expire after 24 hours
  approvedAt: timestamp('approved_at'),
  sentAt: timestamp('sent_at')
  //timestampEastern: timestamp('timestamp_eassentAthe approved message was actually sent
});

// User-specific blocked topics for enhanced AI moderation
export const userBlockedTopics = pgTable('user_blocked_topics', {
  id: serial('id').primaryKey(),
  parentPhone: text('parent_phone').notNull(), // Encrypted phone number
  topicName: text('topic_name').notNull(), // e.g., "school grades", "medical issues", "finances"
  topicDescription: text('topic_description'), // Optional detailed description
  severity: text('severity').notNull().default('medium'), // 'low', 'medium', 'high' - how strictly to filter
  addedAt: timestamp('added_at').defaultNow(),
  isActive: boolean('is_active').notNull().default(true),
});

export const insertUserBlockedTopicSchema = createInsertSchema(userBlockedTopics).pick({
  parentPhone: true,
  topicName: true,
  topicDescription: true,
  severity: true,
  isActive: true,
});

export type InsertUserBlockedTopic = z.infer<typeof insertUserBlockedTopicSchema>;
export type UserBlockedTopic = typeof userBlockedTopics.$inferSelect;

// Blocked messages - stored separately for legal compliance (not linkable to sender identity)
export const blockedMessages = pgTable('blocked_messages', {
  id: serial('id').primaryKey(),
  blockedDate: text('blocked_date').notNull(), // Date only (no timestamp) - format: YYYY-MM-DD
  attemptedMessage: text('attempted_message').notNull(), // Original blocked message content
  moderationType: text('moderation_type').notNull(), // 'block' or 'block_with_rewrite'
  suggestedRewrite: text('suggested_rewrite'), // AI suggested rewrite (if applicable)
  wasAccepted: boolean('was_accepted').default(false), // Whether rewrite was accepted for sending
  createdAt: timestamp('created_at').defaultNow(), // For internal tracking only
});

export const insertBlockedMessageSchema = createInsertSchema(blockedMessages).pick({
  blockedDate: true,
  attemptedMessage: true,
  moderationType: true,  
  suggestedRewrite: true,
  wasAccepted: true,
});

export type InsertBlockedMessage = z.infer<typeof insertBlockedMessageSchema>;
export type BlockedMessage = typeof blockedMessages.$inferSelect;

// Children's names for each user to provide context to AI moderation
export const userChildren = pgTable('user_children', {
  id: serial('id').primaryKey(),
  parentPhone: text('parent_phone').notNull(), // Encrypted phone number
  childName: text('child_name').notNull(), // e.g., "Emma", "Jake"
  childAge: integer('child_age'), // Optional age for better context
  childNickname: text('child_nickname'), // Optional nickname for better AI context
  addedAt: timestamp('added_at').defaultNow(),
  isActive: boolean('is_active').notNull().default(true),
});

export const insertUserChildSchema = createInsertSchema(userChildren).pick({
  parentPhone: true,
  childName: true,
  childAge: true,
  childNickname: true,
  isActive: true,
});

export type InsertUserChild = z.infer<typeof insertUserChildSchema>;
export type UserChild = typeof userChildren.$inferSelect;

// Admin users for the admin interface
export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// System logs for admin actions and audit trail
export const systemLogs = pgTable('system_logs', {
  id: serial('id').primaryKey(),
  action: text('action').notNull(),
  details: text('details'),
  adminUserId: integer('admin_user_id').references(() => adminUsers.id),
  loggedAt: timestamp('logged_at').defaultNow(),
});

// Schema exports for the new tables
export const insertRelationshipSchema = createInsertSchema(relationships).pick({
  parentAPhone: true,
  parentBPhone: true,
  proxyNumber: true,
  isTalkBackMode: true,
  notes: true,
});

export const insertMessageSchema = createInsertSchema(messages).pick({
  relationshipId: true,
  senderId: true,
  receiverId: true,
  fromPhone: true,
  toPhone: true,
  originalMessage: true,
  finalMessage: true,
  moderationAction: true,
  twilioMessageId: true,
});

export const insertPendingApprovalSchema = createInsertSchema(pendingApprovals).pick({
  relationshipId: true,
  messageId: true,
  fromPhone: true,
  toPhone: true,
  originalMessage: true,
  suggestedRewrite: true,
  moderationReason: true,
  approvalToken: true,
  expiresAt: true,
});

export const insertAdminUserSchema = createInsertSchema(adminUsers).pick({
  username: true,
  passwordHash: true,
});

export const insertSystemLogSchema = createInsertSchema(systemLogs).pick({
  action: true,
  details: true,
  adminUserId: true,
});

export type InsertRelationship = z.infer<typeof insertRelationshipSchema>;
export type Relationship = typeof relationships.$inferSelect;
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;
export type InsertPendingApproval = z.infer<typeof insertPendingApprovalSchema>;
export type PendingApproval = typeof pendingApprovals.$inferSelect;
export type InsertAdminUser = z.infer<typeof insertAdminUserSchema>;
export type AdminUser = typeof adminUsers.$inferSelect;
export type InsertSystemLog = z.infer<typeof insertSystemLogSchema>;
export type SystemLog = typeof systemLogs.$inferSelect;

// User OTP authentication table for user portal access
export const userOtps = pgTable('user_otps', {
  id: serial('id').primaryKey(),
  phoneNumber: text('phone_number').notNull(),
  otpCode: text('otp_code').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  isUsed: boolean('is_used').notNull().default(false),
});

export const insertUserOtpSchema = createInsertSchema(userOtps).pick({
  phoneNumber: true,
  otpCode: true,
  expiresAt: true,
});

export type InsertUserOtp = z.infer<typeof insertUserOtpSchema>;
export type UserOtp = typeof userOtps.$inferSelect;

// User profiles for phone-number-based settings and preferences
export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  phoneNumber: text('phone_number').notNull().unique(), // Encrypted phone number
  acceptsMediaContent: boolean('accepts_media_content').notNull().default(true), // Accept MMS: photos, videos, audio
  displayName: text('display_name'), // Optional display name for user
  attorneyId: integer('attorney_id').references(() => lawyers.id), // Selected attorney for message access
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Lawyers table for legal partner access to message history
export const lawyers = pgTable('lawyers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(), // Full name of the lawyer
  city: text('city').notNull(),
  state: text('state').notNull(),
  cellPhone: text('cell_phone').notNull().unique(), // Primary phone for OTP login
  alternatePhone: text('alternate_phone'), // Optional alternate contact
  smsAcknowledged: boolean('sms_acknowledged').notNull().default(false), // Confirmed SMS OTP requirement understanding
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Lawyer OTP authentication table for legal partner portal access
export const lawyerOtps = pgTable('lawyer_otps', {
  id: serial('id').primaryKey(),
  phoneNumber: text('phone_number').notNull(),
  otpCode: text('otp_code').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  isUsed: boolean('is_used').notNull().default(false),
});

export const insertUserProfileSchema = createInsertSchema(userProfiles).pick({
  phoneNumber: true,
  acceptsMediaContent: true,
  displayName: true,
  attorneyId: true,
});

export const updateUserProfileSchema = createInsertSchema(userProfiles).pick({
  acceptsMediaContent: true,
  displayName: true,
  attorneyId: true,
}).partial();

export const insertLawyerSchema = createInsertSchema(lawyers).pick({
  name: true,
  city: true,
  state: true,
  cellPhone: true,
  alternatePhone: true,
  smsAcknowledged: true,
});

export const insertLawyerOtpSchema = createInsertSchema(lawyerOtps).pick({
  phoneNumber: true,
  otpCode: true,
  expiresAt: true,
});

export type InsertUserProfile = z.infer<typeof insertUserProfileSchema>;
export type UpdateUserProfile = z.infer<typeof updateUserProfileSchema>;
export type UserProfile = typeof userProfiles.$inferSelect;
export type InsertLawyer = z.infer<typeof insertLawyerSchema>;
export type Lawyer = typeof lawyers.$inferSelect;
export type InsertLawyerOtp = z.infer<typeof insertLawyerOtpSchema>;
export type LawyerOtp = typeof lawyerOtps.$inferSelect;

// Proxy numbers table for managing available SMS proxy numbers
export const proxyNumbers = pgTable('proxy_numbers', {
  id: serial('id').primaryKey(),
  phoneNumber: text('phone_number').notNull().unique(),
  isProduction: boolean('is_production').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes'), // Optional notes about this proxy number
  createdAt: timestamp('created_at').defaultNow(),
});

export const insertProxyNumberSchema = createInsertSchema(proxyNumbers).pick({
  phoneNumber: true,
  isProduction: true,
  isActive: true,
  notes: true,
});

export const session = pgTable("session", {
  sid: varchar("sid").primaryKey(),
  sess: json("sess").notNull(),
  expire: timestamp("expire").notNull(),
});

export type InsertProxyNumber = z.infer<typeof insertProxyNumberSchema>;
export type ProxyNumber = typeof proxyNumbers.$inferSelect;

// Imported messages table for CSV data uploads
export const importedMessages = pgTable('imported_messages', {
  id: serial('id').primaryKey(),
  msgDate: timestamp('msg_date').notNull(), // Converted from CSV date format
  messageText: text('message_text').notNull(), // Original message content
  encryptedMessageText: text('encrypted_message_text'), // Non-deterministically encrypted message content
  fromPhone: text('from_phone').notNull(), // Encrypted phone (from CSV)
  toPhone: text('to_phone').notNull(), // Encrypted phone (from CSV)
  relationshipId: integer('relationship_id'), // From CSV
  senderId: integer('sender_id'), // From CSV
  receiverId: integer('receiver_id'), // From CSV
  importedAt: timestamp('imported_at').defaultNow(), // When this record was imported
  importBatch: text('import_batch'), // Optional batch identifier for tracking imports
});

export const insertImportedMessageSchema = createInsertSchema(importedMessages).pick({
  msgDate: true,
  messageText: true,
  encryptedMessageText: true,
  fromPhone: true,
  toPhone: true,
  relationshipId: true,
  senderId: true,
  receiverId: true,
  importBatch: true,
});

export type InsertImportedMessage = z.infer<typeof insertImportedMessageSchema>;
export type ImportedMessage = typeof importedMessages.$inferSelect;

// Moderation settings table for user preferences
export const moderationSettings = pgTable('moderation_settings', {
  id: serial('id').primaryKey(),
  parentPhone: text('parent_phone').notNull(),
  focusChildrenOnly: boolean('focus_children_only').notNull().default(false),
  allowPersonalRelationship: boolean('allow_personal_relationship').notNull().default(true),
  profanitySetting: text('profanity_setting').notNull().default('dont-allow'), // 'dont-allow' | 'allow-non-targeting'
  profanityStrictness: text('profanity_strictness').notNull().default('avoid-all'), // 'avoid-all' | 'block-severe'
  kindnessSetting: text('kindness_setting').notNull().default('nice'), // 'nice' | 'direct'
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const insertModerationSettingsSchema = createInsertSchema(moderationSettings).pick({
  parentPhone: true,
  focusChildrenOnly: true,
  allowPersonalRelationship: true,
  profanitySetting: true,
  profanityStrictness: true,
  kindnessSetting: true,
});

export const updateModerationSettingsSchema = createInsertSchema(moderationSettings).pick({
  focusChildrenOnly: true,
  allowPersonalRelationship: true,
  profanitySetting: true,
  profanityStrictness: true,
  kindnessSetting: true,
}).partial();

export type InsertModerationSettings = z.infer<typeof insertModerationSettingsSchema>;
export type UpdateModerationSettings = z.infer<typeof updateModerationSettingsSchema>;
export type ModerationSettings = typeof moderationSettings.$inferSelect;
