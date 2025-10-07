import {
  User, Relationship, Message, UserBlockedTopic, UserChild,
  AdminUser, SystemLog, PendingApproval, UserOtp, UserProfile, Lawyer, ProxyNumber,
  InsertUser, InsertRelationship, InsertMessage,
  InsertUserBlockedTopic, InsertUserChild,
  InsertAdminUser, InsertSystemLog, InsertPendingApproval, InsertBlockedMessage, BlockedMessage, InsertUserOtp, InsertUserProfile, UpdateUserProfile, InsertProxyNumber,
  ModerationSettings, InsertModerationSettings, UpdateModerationSettings
} from "@shared/schema";
import { db } from "./db";
import { eq, isNull, gte, desc, and, lt, or, sql } from "drizzle-orm";
import { encryptionService } from "./services/encryption";
import { deterministicEncryptionService } from "./services/deterministicEncryption";
import { phoneFormatToStore } from "@shared/phoneUtils";
import { phoneFormatToDisplay } from "@shared/phoneUtils";
import {
  users, relationships, messages, userBlockedTopics, userChildren,
  adminUsers, systemLogs, pendingApprovals, blockedMessages, userOtps, userProfiles, lawyers, proxyNumbers, moderationSettings
} from "@shared/schema";

export interface IStorage {
  // User operations
  getUser(id: number): Promise<User | undefined>;
  getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined>;
  getUserIdByPhoneNumber(phoneNumber: string): Promise<number>;
  createUser(user: InsertUser): Promise<User>;
  getAllUsers(): Promise<User[]>;
  updateUserPhoneNumber(id: number, phoneNumber: string): Promise<void>;

  // Relationship operations
  createRelationship(relationship: InsertRelationship): Promise<Relationship>;
  getRelationship(id: number): Promise<Relationship | undefined>;
  getRelationships(): Promise<Relationship[]>;
  updateRelationship(id: number, updates: Partial<InsertRelationship>): Promise<void>;
  getActiveRelationships(): Promise<Relationship[]>;
  endRelationship(id: number): Promise<void>;

  // Message operations
  createMessage(message: InsertMessage): Promise<Message>;
  getMessage(id: number): Promise<Message | undefined>;
  getMessages(): Promise<Message[]>;
  getMessagesByRelationship(relationshipId: number): Promise<Message[]>;
  getRelationshipByProxyNumber(proxyNumber: string, incomingFromPhone?: string): Promise<Relationship | undefined>;
  getRecentMessagesByRelationship(relationshipId: number, limit?: number): Promise<Message[]>;
  updateMessageStatus(twilioMessageId: string, status: string, errorCode?: string, errorMessage?: string): Promise<void>;
  updateMessageModerationStatus(messageId: number, moderationAction: string, sentAt?: Date): Promise<void>;
  updateMessageApprovalStatus(messageId: number, approvalStatus: string, approvedAt: Date): Promise<void>;

  // Message search operations for legal interface
  getMessagesByPhoneAndDateRange(phone: string, startDate: Date, endDate: Date): Promise<Message[]>;
  getMessagesByUserIdAndDateRange(userId: number, startDate: Date, endDate: Date): Promise<Message[]>;
  getAllPhoneNumbers(): Promise<{phone: string, displayName: string, relationshipId: number}[]>;

  // Blocked messages operations (legal compliance - no linkage to sender identity)
  createBlockedMessage(message: InsertBlockedMessage): Promise<BlockedMessage>;
  getBlockedMessagesCount(): Promise<number>;
  getBlockedMessagesAnalytics(): Promise<{total: number, withRewrites: number, acceptedRewrites: number}>;

  // Pending approval operations - for secure message approval workflow
  createPendingApproval(approval: InsertPendingApproval): Promise<PendingApproval>;
  getPendingApproval(id: number): Promise<PendingApproval | undefined>;
  getPendingApprovalByToken(token: string): Promise<PendingApproval | undefined>;
  getPendingApprovalByPhone(phone: string): Promise<PendingApproval | undefined>;
  updatePendingApprovalStatus(id: number, status: 'approved' | 'rejected' | 'expired' | 'invalidated'): Promise<void>;
  getActivePendingApprovals(relationshipId: number): Promise<PendingApproval[]>;
  expireOldPendingApprovals(): Promise<void>;

  // User blocked topics operations
  createUserBlockedTopic(topic: InsertUserBlockedTopic): Promise<UserBlockedTopic>;
  getUserBlockedTopics(parentPhone: string): Promise<UserBlockedTopic[]>;
  getUserBlockedTopicById(id: number): Promise<UserBlockedTopic | undefined>;
  updateUserBlockedTopic(id: number, updates: Partial<InsertUserBlockedTopic>): Promise<void>;
  deleteUserBlockedTopic(id: number): Promise<void>;

  // User children operations
  createUserChild(child: InsertUserChild): Promise<UserChild>;
  getUserChildren(parentPhone: string): Promise<UserChild[]>;
  getUserChildById(id: number): Promise<UserChild | undefined>;
  getUserChild(childId: number): Promise<UserChild | undefined>;
  updateUserChild(childId: number, data: {
    childName: string;
    childAge?: number;
    childNickname?: string | null;
  }): Promise<UserChild>;
  updateUserChild(id: number, updates: Partial<InsertUserChild>): Promise<void>;
  deleteUserChild(id: number): Promise<void>;

  // Consolidated relationship configuration operations
  getRelationshipBlockedTopics(relationshipId: number): Promise<UserBlockedTopic[]>;
  getRelationshipChildren(relationshipId: number): Promise<UserChild[]>;

  // Admin operations
  createAdminUser(admin: InsertAdminUser): Promise<AdminUser>;
  getAdminUser(id: number): Promise<AdminUser | undefined>;
  getAdminUserByUsername(username: string): Promise<AdminUser | undefined>;

  // System logging
  createSystemLog(log: InsertSystemLog): Promise<SystemLog>;
  getSystemLogs(limit?: number): Promise<SystemLog[]>;

  // User portal authentication operations
  createUserOtp(otp: InsertUserOtp): Promise<UserOtp>;
  verifyUserOtp(phoneNumber: string, otpCode: string): Promise<boolean>;
  hasActiveRelationship(phoneNumber: string): Promise<boolean>;
  getRelationshipByPhoneNumber(phoneNumber: string): Promise<Relationship | undefined>;

  // User profile operations (phone-number-based settings)
  createUserProfile(profile: InsertUserProfile): Promise<UserProfile>;
  getUserProfile(phoneNumber: string): Promise<UserProfile | undefined>;
  updateUserProfile(phoneNumber: string, updates: UpdateUserProfile): Promise<void>;
  getUserProfileById(id: number): Promise<UserProfile | undefined>;
  getAllUserProfiles(): Promise<UserProfile[]>;
  backfillUserProfiles(): Promise<{created: number, skipped: number, errors: number}>;

  // Lawyer operations
  getAllLawyers(): Promise<Lawyer[]>;
  getLawyerById(id: number): Promise<Lawyer | undefined>;
  getLawyerByPhone(cellPhone: string): Promise<Lawyer | undefined>;
  createLawyer(lawyer: any): Promise<Lawyer>;

  // Proxy number operations
  getAllProxyNumbers(): Promise<ProxyNumber[]>;
  getActiveProxyNumbers(): Promise<ProxyNumber[]>;
  getProxyNumberById(id: number): Promise<ProxyNumber | undefined>;
  createProxyNumber(proxyNumber: InsertProxyNumber): Promise<ProxyNumber>;

  // Moderation Settings Methods
  getModerationSettings(parentPhone: string): Promise<ModerationSettings | null>;
  createModerationSettings(data: InsertModerationSettings): Promise<ModerationSettings>;
  updateModerationSettings(parentPhone: string, data: UpdateModerationSettings): Promise<ModerationSettings>;
  getOrCreateModerationSettings(parentPhone: string): Promise<ModerationSettings>;
}

export class DatabaseStorage implements IStorage {
  constructor() {
    // Initialize database tables on startup
    this.initializeDatabase();
  }

  private async initializeDatabase() {
    try {
      // Database tables will be created on first use - no auto sample data
      console.log('💾 Database initialized - tables created as needed');
    } catch (error) {
      console.log('💾 Database tables will be created on first use');
    }
  }

  // Database operations using Drizzle ORM
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.phoneNumber, phoneNumber));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async getAllUsers(): Promise<User[]> {
    return await db.select().from(users);
  }

  async updateUserPhoneNumber(id: number, phoneNumber: string): Promise<void> {
    await db.update(users).set({ phoneNumber }).where(eq(users.id, id));
  }


  async createRelationship(data: InsertRelationship): Promise<Relationship> {
    // First, check for existing active relationships with the same phone numbers
    const existingRelationships = await db.select().from(relationships)
      .where(isNull(relationships.endedAt));

    for (const existing of existingRelationships) {
      try {
        let existingParentA = existing.parentAPhone;
        let existingParentB = existing.parentBPhone;

        // Decrypt existing phone numbers if encrypted
        if (existing.parentAPhone && (existing.parentAPhone.startsWith('det:') || existing.parentAPhone.startsWith('enc:'))) {
          existingParentA = deterministicEncryptionService.decryptDeterministic(existing.parentAPhone);
        }

        if (existing.parentBPhone !== "TALKBACK" && existing.parentBPhone && (existing.parentBPhone.startsWith('det:') || existing.parentBPhone.startsWith('enc:'))) {
          existingParentB = deterministicEncryptionService.decryptDeterministic(existing.parentBPhone);
        }

        // Check for conflicts with new relationship
        const newParentA = data.parentAPhone;
        const newParentB = data.parentBPhone;

        // Normalize phone numbers for comparison
        const normalizeForComparison = (phone: string) => {
          const digits = phone.replace(/\D/g, '');
          return digits.length === 11 && digits.startsWith('1') ? digits.substring(1) : digits;
        };

        const existingANorm = normalizeForComparison(existingParentA);
        const existingBNorm = existingParentB !== "TALKBACK" ? normalizeForComparison(existingParentB) : existingParentB;
        const newANorm = normalizeForComparison(newParentA);
        const newBNorm = newParentB !== "TALKBACK" ? normalizeForComparison(newParentB) : newParentB;

        // Check if phone numbers conflict AND they're using the same proxy number
        const phoneNumberConflict = (existingANorm === newANorm) ||
            (existingBNorm !== "TALKBACK" && existingBNorm === newANorm) ||
            (newBNorm !== "TALKBACK" && existingANorm === newBNorm) ||
            (existingBNorm !== "TALKBACK" && newBNorm !== "TALKBACK" && existingBNorm === newBNorm);

        const sameProxyNumber = existing.proxyNumber === data.proxyNumber;

        if (phoneNumberConflict && sameProxyNumber) {

          console.log(`⚠️  Found existing active relationship ${existing.id} with conflicting phone number on same proxy`);
          console.log(`   Existing: Parent A=${existingParentA ? existingParentA.substring(0, 3) + '***' : 'none'}, Parent B=${existingParentB === 'TALKBACK' ? 'TALKBACK' : existingParentB ? existingParentB.substring(0, 3) + '***' : 'none'}, Proxy=${existing.proxyNumber}`);
          console.log(`   New: Parent A=${newParentA ? newParentA.substring(0, 3) + '***' : 'none'}, Parent B=${newParentB === 'TALKBACK' ? 'TALKBACK' : newParentB ? newParentB.substring(0, 3) + '***' : 'none'}, Proxy=${data.proxyNumber}`);
          console.log(`   Ending existing relationship to prevent conflicts`);

          // End the existing relationship
          await db.update(relationships)
            .set({ endedAt: new Date() })
            .where(eq(relationships.id, existing.id));
        } else if (phoneNumberConflict && !sameProxyNumber) {
          // Phone number overlap with different proxy numbers is allowed by design
          // Multiple relationships per phone number are supported when using different proxy numbers
        }
      } catch (error) {
        console.error(`Error checking existing relationship ${existing.id}:`, error);
      }
    }

    // Create the new relationship (encrypt if needed)
    const shouldEncrypt = (value: string) => {
      // Don't encrypt special values, already encrypted values, or empty strings
      return value &&
             value !== 'TALKBACK' &&
             !value.startsWith('det:') &&
             !value.startsWith('enc:');
    };

    const relationshipData = {
      ...data,
      // Encrypt phone numbers unless they are special values or already encrypted
      parentAPhone: shouldEncrypt(data.parentAPhone) ? deterministicEncryptionService.encryptDeterministic(data.parentAPhone) : data.parentAPhone,
      parentBPhone: shouldEncrypt(data.parentBPhone) ? deterministicEncryptionService.encryptDeterministic(data.parentBPhone) : data.parentBPhone
    };

    const [result] = await db.insert(relationships).values(relationshipData).returning();
    console.log(`✅ Created new relationship ${result.id} with unique phone numbers`);

    // Ensure user profiles exist for both phone numbers
    await this.ensureUserProfileForPhone(data.parentAPhone);
    if (data.parentBPhone !== 'TALKBACK') {
      await this.ensureUserProfileForPhone(data.parentBPhone);
    }

    return result;
  }

  async getRelationship(id: number): Promise<Relationship | undefined> {
    const [relationship] = await db.select().from(relationships).where(eq(relationships.id, id));
    return relationship || undefined;
  }

  async getRelationships(): Promise<Relationship[]> {
    return await db.select().from(relationships);
  }

  async updateRelationship(id: number, updates: Partial<InsertRelationship>): Promise<void> {
    // Check if parent phone numbers are being updated
    if (updates.parentAPhone || updates.parentBPhone) {
      // Encrypt phone numbers if needed before update
      const shouldEncrypt = (value: string) => {
        return value &&
               value !== 'TALKBACK' &&
               !value.startsWith('det:') &&
               !value.startsWith('enc:');
      };

      const updateData = {
        ...updates,
        // Encrypt phone numbers unless they are special values or already encrypted
        ...(updates.parentAPhone && {
          parentAPhone: shouldEncrypt(updates.parentAPhone) ?
            deterministicEncryptionService.encryptDeterministic(updates.parentAPhone) :
            updates.parentAPhone
        }),
        ...(updates.parentBPhone && {
          parentBPhone: shouldEncrypt(updates.parentBPhone) ?
            deterministicEncryptionService.encryptDeterministic(updates.parentBPhone) :
            updates.parentBPhone
        })
      };

      await db.update(relationships).set(updateData).where(eq(relationships.id, id));

      // Ensure user profiles exist for new phone numbers
      if (updates.parentAPhone) {
        await this.ensureUserProfileForPhone(updates.parentAPhone);
      }
      if (updates.parentBPhone && updates.parentBPhone !== 'TALKBACK') {
        await this.ensureUserProfileForPhone(updates.parentBPhone);
      }
    } else {
      // No phone number changes, do normal update
      await db.update(relationships).set(updates).where(eq(relationships.id, id));
    }
  }

  async getActiveRelationships(): Promise<Relationship[]> {
    return await db.select().from(relationships).where(isNull(relationships.endedAt));
  }

  async endRelationship(id: number): Promise<void> {
    await db.update(relationships).set({ endedAt: new Date() }).where(eq(relationships.id, id));
  }

  async createMessage(insertMessage: InsertMessage): Promise<Message> {
    try {
      console.log('💾 Creating message with data:', {
        relationshipId: insertMessage.relationshipId,
        fromPhone: insertMessage.fromPhone,
        toPhone: insertMessage.toPhone,
        originalMessage: insertMessage.originalMessage?.substring(0, 50) + '...',
        twilioMessageId: insertMessage.twilioMessageId
      });

      // Need to convert phone numbers to user IDs since the actual database uses sender_id/receiver_id
      // First normalize phone numbers to standard format, then get or create users
      const normalizedFromPhone = phoneFormatToStore(insertMessage.fromPhone);
      const normalizedToPhone = phoneFormatToStore(insertMessage.toPhone);

      const senderUser = await this.getOrCreateUser(normalizedFromPhone);
      const receiverUser = await this.getOrCreateUser(normalizedToPhone);

      console.log('👤 Found/created users:', {
        sender: { id: senderUser.id, phone: senderUser.phoneNumber },
        receiver: { id: receiverUser.id, phone: receiverUser.phoneNumber }
      });

      // Encrypt phone numbers for storage
      const encryptedFromPhone = deterministicEncryptionService.encryptDeterministic(normalizedFromPhone);
      const encryptedToPhone = deterministicEncryptionService.encryptDeterministic(normalizedToPhone);

      // Handle special case for rewritten messages - don't encrypt ~not saved~
      let encryptedOriginalMessage: string | null = null;
      if (insertMessage.originalMessage) {
        if (insertMessage.originalMessage === '~not saved~') {
          encryptedOriginalMessage = '~not saved~'; // Store as plaintext
        } else {
          encryptedOriginalMessage = encryptionService.encrypt(insertMessage.originalMessage);
        }
      }

      const encryptedFinalMessage = insertMessage.finalMessage
        ? encryptionService.encrypt(insertMessage.finalMessage)
        : null;

      console.log('🔐 Message content encrypted for storage');

      // Insert using raw SQL with the actual database schema
      const result = await db.execute(sql`
        INSERT INTO messages (
          relationship_id, sender_id, receiver_id, from_phone, to_phone,
          original_message, processed_message, moderation_action, status, twilio_sid, timestamp_eastern
        ) VALUES (
          ${insertMessage.relationshipId},
          ${senderUser.id},
          ${receiverUser.id},
          ${encryptedFromPhone},
          ${encryptedToPhone},
          ${encryptedOriginalMessage},
          ${encryptedFinalMessage},
          ${insertMessage.moderationAction},
          'queued',
          ${insertMessage.twilioMessageId},
          NOW()
        ) RETURNING *
      `);

      const rows = Array.isArray(result) ? result : result.rows || [];
      const messageRow = rows[0];

      console.log('✅ Message saved to database with ID:', messageRow.id);

      return {
        id: messageRow.id,
        relationshipId: messageRow.relationship_id,
        senderId: senderUser.id,
        receiverId: receiverUser.id,
        fromPhone: insertMessage.fromPhone,
        toPhone: insertMessage.toPhone,
        originalMessage: insertMessage.originalMessage || null,
        finalMessage: insertMessage.finalMessage || null,
        moderationAction: insertMessage.moderationAction || null,
        timestampEastern: new Date(messageRow.timestamp_eastern),
        twilioMessageId: insertMessage.twilioMessageId || null,
        deliveryStatus: 'sent',
        errorCode: null,
        errorMessage: null,
        statusUpdatedAt: new Date(messageRow.timestamp_eastern)
      };
    } catch (error) {
      console.error('❌ Error in createMessage:', error);
      throw error;
    }
  }

  // Public method to get user ID by phone number (creates if needed)
  async getUserIdByPhoneNumber(phoneNumber: string): Promise<number> {
    const user = await this.getOrCreateUser(phoneNumber);
    return user.id;
  }

  // Helper method to get or create user by phone number
  private async getOrCreateUser(phoneNumber: string): Promise<{id: number, phoneNumber: string}> {
    // Encrypt phone number for database lookup
    const encryptedPhoneNumber = deterministicEncryptionService.encryptDeterministic(phoneNumber);

    // First try to find existing user with encrypted phone number
    const existingResult = await db.execute(sql`
      SELECT id, phone_number FROM users WHERE phone_number = ${encryptedPhoneNumber}
    `);
    const existingRows = Array.isArray(existingResult) ? existingResult : existingResult.rows || [];

    if (existingRows.length > 0) {
      return { id: existingRows[0].id, phoneNumber: phoneNumber }; // Return original unencrypted phone
    }

    // Create new user if not found, storing encrypted phone number
    const createResult = await db.execute(sql`
      INSERT INTO users (phone_number, created_at) VALUES (${encryptedPhoneNumber}, NOW()) RETURNING id, phone_number
    `);
    const createRows = Array.isArray(createResult) ? createResult : createResult.rows || [];

    return { id: createRows[0].id, phoneNumber: phoneNumber }; // Return original unencrypted phone
  }

  async getMessage(id: number): Promise<Message | undefined> {
    const [message] = await db.select().from(messages).where(eq(messages.id, id));
    return message || undefined;
  }

  async getMessages(): Promise<Message[]> {
    return await db.select().from(messages);
  }

  async getMessagesByRelationship(relationshipId: number): Promise<Message[]> {
    // Use raw SQL to query the actual database schema
    const result = await db.execute(sql`
      SELECT m.*,
             m.from_phone,
             m.to_phone
      FROM messages m
      WHERE m.relationship_id = ${relationshipId}
        AND m.status = 'sent'
      ORDER BY m.timestamp_eastern DESC
    `);

    // Handle the result properly and map to expected Message type
    const rows = Array.isArray(result) ? result : result.rows || [];
    return rows.map((row: any) => ({
      id: row.id,
      relationshipId: row.relationship_id,
      senderId: row.sender_id,
      receiverId: row.receiver_id,
      fromPhone: row.from_phone,
      toPhone: row.to_phone,
      originalMessage: row.original_message,
      finalMessage: row.processed_message,
      moderationAction: row.status,
      twilioMessageId: row.twilio_sid,
      deliveryStatus: 'sent',
      errorCode: null,
      errorMessage: null,
      timestampEastern: new Date(row.timestamp_eastern),
      statusUpdatedAt: new Date(row.timestamp_eastern)
    }));
  }

  async getRelationshipByProxyNumber(proxyNumber: string, incomingFromPhone?: string): Promise<Relationship | undefined> {
    console.log(`🔍 Looking for relationship with proxy number: "${proxyNumber}"`);
    if (incomingFromPhone) {
      console.log(`📞 Incoming from: "${incomingFromPhone}"`);
    }

    // Normalize phone number using centralized function
    const normalizedInput = phoneFormatToStore(proxyNumber);

    // Get all active relationships and check normalized phone numbers
    const allRelationships = await db.select().from(relationships)
      .where(isNull(relationships.endedAt));

    console.log('📊 All active relationships in database:');
    const matchingRelationships: any[] = [];

    allRelationships.forEach(rel => {
      const normalizedProxy = phoneFormatToStore(rel.proxyNumber);
      const matches = normalizedProxy === normalizedInput;
      console.log(`   ID ${rel.id}: proxy="${rel.proxyNumber}", normalized="${normalizedProxy}", matches=${matches}, talkback=${rel.isTalkBackMode}`);

      if (matches) {
        matchingRelationships.push(rel);
      }
    });

    if (matchingRelationships.length === 0) {
      console.log(`❌ No active relationship found for proxy number: "${proxyNumber}" (normalized: "${normalizedInput}")`);
      return undefined;
    }

    console.log(`🔍 Found ${matchingRelationships.length} matching relationships`);

    // If we have multiple matching relationships, this indicates a data integrity issue
    if (matchingRelationships.length > 1) {
      console.warn(`⚠️  DATA INTEGRITY WARNING: Found ${matchingRelationships.length} active relationships with same proxy number`);
      console.warn(`⚠️  This should not happen - each phone number should only have one active relationship`);

      // If we have an incoming phone number, find the one that matches
      if (incomingFromPhone) {
        console.log(`🎯 Finding relationship for incoming phone: ${incomingFromPhone}`);

        for (const rel of matchingRelationships) {
          try {
            let parentAPhone = rel.parentAPhone;
            let parentBPhone = rel.parentBPhone;

            // Decrypt if needed
            if (rel.parentAPhone && (rel.parentAPhone.startsWith('det:') || rel.parentAPhone.startsWith('enc:'))) {
              parentAPhone = deterministicEncryptionService.decryptDeterministic(rel.parentAPhone);
            }

            if (rel.parentBPhone !== "TALKBACK" && rel.parentBPhone && (rel.parentBPhone.startsWith('det:') || rel.parentBPhone.startsWith('enc:'))) {
              parentBPhone = deterministicEncryptionService.decryptDeterministic(rel.parentBPhone);
            }

            // Normalize for comparison
            const normalizeForComparison = (phone: string) => {
              const digits = phone.replace(/\D/g, '');
              return digits.length === 11 && digits.startsWith('1') ? digits.substring(1) : digits;
            };

            const normalizedIncoming = normalizeForComparison(incomingFromPhone);
            const normalizedParentA = normalizeForComparison(parentAPhone);
            const normalizedParentB = parentBPhone !== "TALKBACK" ? normalizeForComparison(parentBPhone) : null;

            console.log(`   Testing relationship ${rel.id}:`);
            console.log(`     Incoming: "${normalizedIncoming}" vs Parent A: "${normalizedParentA}" = ${normalizedIncoming === normalizedParentA}`);
            if (normalizedParentB) {
              console.log(`     Incoming: "${normalizedIncoming}" vs Parent B: "${normalizedParentB}" = ${normalizedIncoming === normalizedParentB}`);
            }

            if (normalizedIncoming === normalizedParentA || (normalizedParentB && normalizedIncoming === normalizedParentB)) {
              console.log(`✅ Found matching relationship ${rel.id} for phone ${incomingFromPhone}`);

              // Decrypt and return this relationship
              return {
                ...rel,
                parentAPhone: parentAPhone,
                parentBPhone: parentBPhone
              };
            }
          } catch (error) {
            console.error(`Error checking relationship ${rel.id}:`, error);
          }
        }

        console.error(`❌ No relationship found for incoming phone ${incomingFromPhone} among ${matchingRelationships.length} candidates`);
        return undefined;
      }

      // If no incoming phone context, we can't determine which relationship to use
      console.error(`❌ Cannot determine correct relationship without incoming phone context`);
      return undefined;
    }

    // Single relationship found - process normally
    const relationship = matchingRelationships[0];
    console.log(`✅ Found single active relationship ${relationship.id} for proxy number: "${proxyNumber}"`);

    // Decrypt phone numbers for webhook processing (handle both encrypted and plain text)
    try {
      let parentAPhone = relationship.parentAPhone;
      let parentBPhone = relationship.parentBPhone;

      // Check if phone numbers are encrypted with deterministic encryption
      if (relationship.parentAPhone && (relationship.parentAPhone.startsWith('det:') || relationship.parentAPhone.startsWith('enc:'))) {
        parentAPhone = deterministicEncryptionService.decryptDeterministic(relationship.parentAPhone);
      }

      if (relationship.parentBPhone === "TALKBACK") {
        parentBPhone = relationship.parentBPhone;
      } else if (relationship.parentBPhone && (relationship.parentBPhone.startsWith('det:') || relationship.parentBPhone.startsWith('enc:'))) {
        parentBPhone = deterministicEncryptionService.decryptDeterministic(relationship.parentBPhone);
      } else {
        parentBPhone = relationship.parentBPhone;
      }

      return {
        ...relationship,
        parentAPhone,
        parentBPhone
      };
    } catch (error) {
      console.error('Error processing relationship phone numbers:', error);
      return relationship;
    }
  }

  async getRecentMessagesByRelationship(relationshipId: number, limit: number = 3): Promise<Message[]> {
    const oneHourAgo = new Date();
    oneHourAgo.setHours(oneHourAgo.getHours() - 1);

    // Use actual database column names from the messages table
    const result = await db.execute(sql`
      SELECT m.*,
             m.from_phone,
             m.to_phone
      FROM messages m
      WHERE m.relationship_id = ${relationshipId}
        AND m.timestamp_eastern >= ${oneHourAgo.toISOString()}
        AND m.status = 'sent'
      ORDER BY m.timestamp_eastern DESC
      LIMIT ${limit}
    `);

    // Handle the result properly
    const rows = Array.isArray(result) ? result : result.rows || [];

    // Map to expected Message format
    return rows.map((row: any) => ({
      id: row.id,
      relationshipId: row.relationship_id,
      senderId: row.sender_id,
      receiverId: row.receiver_id,
      fromPhone: row.from_phone,
      toPhone: row.to_phone,
      originalMessage: row.original_message,
      finalMessage: row.processed_message || row.original_message,
      moderationAction: row.status || 'pass',
      timestampEastern: new Date(row.timestamp_eastern),
      twilioMessageId: row.twilio_sid,
      deliveryStatus: 'sent',
      errorCode: null,
      errorMessage: null,
      statusUpdatedAt: new Date(row.timestamp_eastern)
    }));
  }

  async updateMessageStatus(twilioMessageId: string, status: string, errorCode?: string, errorMessage?: string): Promise<void> {
    console.log(`📊 Updating message status: SID=${twilioMessageId}, status=${status}`);

    try {
      // Use direct SQL with proper column names that exist in the database
      const statusText = status + (errorCode ? ` (${errorCode})` : '');

      // Execute raw SQL update since column names in schema don't match database
      const result = await db.execute(sql`UPDATE messages SET status = ${statusText} WHERE twilio_sid = ${twilioMessageId} RETURNING id`);

      console.log(`✅ Message status updated successfully for SID: ${twilioMessageId}`);
    } catch (error) {
      console.log(`⚠️ No message found with SID: ${twilioMessageId} or update failed:`, error);
    }
  }

  async updateMessageModerationStatus(messageId: number, moderationAction: string, sentAt?: Date): Promise<void> {
    console.log(`📊 Updating message moderation status: ID=${messageId}, action=${moderationAction}`);

    try {
      // Simply update the moderation action field - status field tracks delivery, not moderation
      await db.execute(sql`
        UPDATE messages
        SET moderation_action = ${moderationAction},
            status_updated_at = ${sentAt || new Date()}
        WHERE id = ${messageId}
        RETURNING id
      `);

      console.log(`✅ Message moderation status updated successfully for ID: ${messageId}`);
    } catch (error) {
      console.error(`❌ Failed to update message moderation status for ID ${messageId}:`, error);
      throw error;
    }
  }

  async updateMessageApprovalStatus(messageId: number, approvalStatus: string, approvedAt: Date): Promise<void> {
    console.log(`📊 Updating message approval status: ID=${messageId}, status=${approvalStatus}`);

    try {
      // Update the delivery status to track approval and sending
      await db.execute(sql`
        UPDATE messages
        SET status = ${approvalStatus},
            status_updated_at = ${approvedAt}
        WHERE id = ${messageId}
        RETURNING id
      `);

      console.log(`✅ Message approval status updated successfully for ID: ${messageId}`);
    } catch (error) {
      console.error(`❌ Failed to update message approval status for ID ${messageId}:`, error);
      throw error;
    }
  }

  // Pending approval operations - ensures secure message approval workflow
  async createPendingApproval(approval: InsertPendingApproval): Promise<PendingApproval> {
    const [pendingApproval] = await db.insert(pendingApprovals).values(approval).returning();
    return pendingApproval;
  }

  async getPendingApproval(id: number): Promise<PendingApproval | undefined> {
    const [approval] = await db.select().from(pendingApprovals).where(eq(pendingApprovals.id, id));
    return approval || undefined;
  }

  async getPendingApprovalByToken(token: string): Promise<PendingApproval | undefined> {
    const [approval] = await db.select().from(pendingApprovals).where(eq(pendingApprovals.approvalToken, token));
    return approval || undefined;
  }

  async getPendingApprovalByPhone(phone: string): Promise<PendingApproval | undefined> {
    // Get the most recent pending approval for this phone number
    const approvals = await db.select().from(pendingApprovals)
      .where(eq(pendingApprovals.status, 'pending'))
      .orderBy(desc(pendingApprovals.createdAt));

    // Find approval by decrypting the fromPhone field
    for (const approval of approvals) {
      try {
        let decryptedFromPhone = approval.fromPhone;
        // Use deterministic decryption if it's a phone number with det: or enc: prefix
        if (approval.fromPhone && (approval.fromPhone.startsWith('det:') || approval.fromPhone.startsWith('enc:'))) {
          decryptedFromPhone = deterministicEncryptionService.decryptDeterministic(approval.fromPhone);
        }
        if (decryptedFromPhone === phone) {
          return approval;
        }
      } catch (error) {
        console.warn('Could not decrypt approval fromPhone:', error);
      }
    }

    return undefined;
  }

  async getPendingApprovalsByPhone(encryptedPhone: string): Promise<PendingApproval[]> {
    // Get all pending approvals for this encrypted phone number
    const approvals = await db.select().from(pendingApprovals)
      .where(eq(pendingApprovals.fromPhone, encryptedPhone))
      .orderBy(desc(pendingApprovals.createdAt));

    return approvals;
  }

  async updatePendingApprovalStatus(id: number, status: 'approved' | 'rejected' | 'expired' | 'invalidated'): Promise<void> {
    const updateData: any = { status };
    if (status === 'approved') {
      updateData.approvedAt = new Date();
    }
    await db.update(pendingApprovals).set(updateData).where(eq(pendingApprovals.id, id));
  }

  async getActivePendingApprovals(relationshipId: number): Promise<PendingApproval[]> {
    return await db.select().from(pendingApprovals)
      .where(and(
        eq(pendingApprovals.relationshipId, relationshipId),
        eq(pendingApprovals.status, 'pending')
      ));
  }

  async expireOldPendingApprovals(): Promise<void> {
    const now = new Date();
    await db.update(pendingApprovals)
      .set({ status: 'expired' })
      .where(and(
        eq(pendingApprovals.status, 'pending'),
        lt(pendingApprovals.expiresAt, now)
      ));
  }

  async getRelationshipMessageStats(relationshipId: number): Promise<{
    totalMessages: number;
    avgPerDay: string;
  }> {
    try {
      // Get relationship creation date
      const relationship = await this.getRelationship(relationshipId);
      if (!relationship) {
        return { totalMessages: 0, avgPerDay: '0.0' };
      }

      const createdAt = new Date(relationship.createdAt);
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      // Determine the start date for calculation (whichever is more recent)
      const startDate = createdAt > thirtyDaysAgo ? createdAt : thirtyDaysAgo;

      // Calculate days the relationship has been active (within last 30 days)
      const daysActive = Math.max(1, Math.ceil((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)));

      // Get total message count for this relationship - count ALL messages regardless of status
      const totalResult = await db.execute(
        sql`SELECT COUNT(*) as count FROM messages WHERE relationship_id = ${relationshipId}`
      );

      // Get message count for last 30 days (or since creation if less than 30 days)
      const recentResult = await db.execute(
        sql`SELECT COUNT(*) as count FROM messages 
            WHERE relationship_id = ${relationshipId} 
            AND timestamp_eastern >= ${startDate.toISOString()}`
      );

      // Debug: Show detailed message breakdown
      const statusBreakdown = await db.execute(
        sql`SELECT status, COUNT(*) as count FROM messages 
            WHERE relationship_id = ${relationshipId} 
            GROUP BY status`
      );

      const getCount = (result: any) => {
        if (Array.isArray(result)) return parseInt(result[0]?.count) || 0;
        return parseInt(result.rows?.[0]?.count) || 0;
      };

      const totalMessages = getCount(totalResult);
      const recentMessages = getCount(recentResult);

      // Log the breakdown for debugging
      console.log(`📊 Message stats for relationship ${relationshipId}:`);
      console.log(`   Total messages: ${totalMessages}`);
      console.log(`   Status breakdown:`);
      const statusRows = Array.isArray(statusBreakdown) ? statusBreakdown : statusBreakdown.rows || [];
      statusRows.forEach((row: any) => {
        console.log(`     ${row.status || 'null'}: ${row.count}`);
      });

      // Calculate average per day
      const avgPerDay = (recentMessages / daysActive).toFixed(1);

      return {
        totalMessages,
        avgPerDay
      };
    } catch (error) {
      console.error(`Error calculating message stats for relationship ${relationshipId}:`, error);
      return { totalMessages: 0, avgPerDay: '0.0' };
    }
  }

  async getAdminStats(): Promise<{
    total_users: number;
    active_relationships: number;
    total_messages: number;
    blocked_messages: number;
  }> {
    try {
      // Use raw SQL queries to avoid schema conflicts
      const userCountResult = await db.execute(sql`SELECT COUNT(*) as count FROM users`);
      const relationshipCountResult = await db.execute(sql`SELECT COUNT(*) as count FROM relationships WHERE ended_at IS NULL`);
      const totalMessagesResult = await db.execute(sql`SELECT COUNT(*) as count FROM messages`);
      // Count blocked messages from the new blocked_messages table for legal compliance
      const blockedMessagesResult = await db.execute(sql`SELECT COUNT(*) as count FROM blocked_messages`);

      // Handle both array and object result formats
      const getUserCount = (result: any) => {
        if (Array.isArray(result)) return parseInt(result[0]?.count) || 0;
        return parseInt(result.rows?.[0]?.count) || 0;
      };

      const userCount = getUserCount(userCountResult);
      const relationshipCount = getUserCount(relationshipCountResult);
      const messageCount = getUserCount(totalMessagesResult);
      const blockedCount = getUserCount(blockedMessagesResult);

      console.log(`📊 Database counts: ${userCount} users, ${relationshipCount} active relationships, ${messageCount} total messages, ${blockedCount} blocked messages`);

      return {
        total_users: userCount,
        active_relationships: relationshipCount,
        total_messages: messageCount,
        blocked_messages: blockedCount
      };
    } catch (error) {
      console.error('Error in getAdminStats:', error);
      // Return default values if query fails
      return {
        total_users: 0,
        active_relationships: 0,
        total_messages: 0,
        blocked_messages: 0
      };
    }
  }

  async createUserBlockedTopic(insertTopic: InsertUserBlockedTopic): Promise<UserBlockedTopic> {
    const encryptedTopic = {
      ...insertTopic,
      parentPhone: deterministicEncryptionService.encryptDeterministic(insertTopic.parentPhone),
      topicName: encryptionService.encrypt(insertTopic.topicName),
      topicDescription: insertTopic.topicDescription ? encryptionService.encrypt(insertTopic.topicDescription) : null
    };
    const [topic] = await db.insert(userBlockedTopics).values(encryptedTopic).returning();
    return this.decryptUserBlockedTopic(topic);
  }

  async getUserBlockedTopics(parentPhone: string): Promise<UserBlockedTopic[]> {
    // Try both encrypted and unencrypted phone numbers for backward compatibility
    const encryptedPhone = deterministicEncryptionService.encryptDeterministic(parentPhone);
    const allTopics = await db.select().from(userBlockedTopics);

    // Filter topics that match either the plain phone or encrypted phone
    const matchedTopics = allTopics.filter(topic => {
      const decryptedPhone = this.safeDecrypt(topic.parentPhone);
      return decryptedPhone === parentPhone || topic.parentPhone === parentPhone;
    });

    return matchedTopics.map(topic => this.decryptUserBlockedTopic(topic));
  }

  async getUserBlockedTopicById(id: number): Promise<UserBlockedTopic | undefined> {
    const [topic] = await db.select().from(userBlockedTopics).where(eq(userBlockedTopics.id, id));
    return topic ? this.decryptUserBlockedTopic(topic) : undefined;
  }

  async updateUserBlockedTopic(id: number, updates: Partial<InsertUserBlockedTopic>): Promise<void> {
    const encryptedUpdates: any = { ...updates };
    if (updates.parentPhone) encryptedUpdates.parentPhone = deterministicEncryptionService.encryptDeterministic(updates.parentPhone);
    if (updates.topicName) encryptedUpdates.topicName = encryptionService.encrypt(updates.topicName);
    if (updates.topicDescription) encryptedUpdates.topicDescription = encryptionService.encrypt(updates.topicDescription);

    await db.update(userBlockedTopics).set(encryptedUpdates).where(eq(userBlockedTopics.id, id));
  }

  async deleteUserBlockedTopic(id: number): Promise<void> {
    await db.delete(userBlockedTopics).where(eq(userBlockedTopics.id, id));
  }

  async createUserChild(child: InsertUserChild): Promise<UserChild> {
    const encryptedChild = {
      ...child,
      parentPhone: deterministicEncryptionService.encryptDeterministic(child.parentPhone),
      childName: encryptionService.encrypt(child.childName),
      childNickname: child.childNickname ? encryptionService.encrypt(child.childNickname) : null
    };
    const [newChild] = await db.insert(userChildren).values(encryptedChild).returning();
    return this.decryptUserChild(newChild);
  }

  async getUserChildren(phoneNumber: string): Promise<Array<{ id: number; name: string; age: number | null; nickname: string | null }>> {
    const encryptedPhone = deterministicEncryptionService.encryptDeterministic(phoneNumber);

    const children = await db.select()
      .from(userChildren)
      .where(
        and(
          eq(userChildren.parentPhone, encryptedPhone),
          eq(userChildren.isActive, true)
        )
      );

    console.log('💾 [STORAGE] getUserChildren raw DB records:', children.length);
    children.forEach((child, idx) => {
      console.log('💾 [STORAGE] Raw child', idx + 1, ':', {
        id: child.id,
        childName: child.childName?.substring(0, 20),
        childNickname: child.childNickname?.substring(0, 20),
        childAge: child.childAge
      });
    });

    const mapped = children.map(child => ({
      id: child.id,
      name: this.safeDecrypt(child.childName),
      age: child.childAge,
      nickname: child.childNickname ? this.safeDecrypt(child.childNickname) : null
    }));

    console.log('💾 [STORAGE] getUserChildren mapped results:');
    mapped.forEach((child, idx) => {
      console.log('💾 [STORAGE] Mapped child', idx + 1, ':', {
        id: child.id,
        name: child.name,
        nickname: child.nickname,
        age: child.age
      });
    });

    return mapped;
  }

  async getUserChildById(id: number): Promise<UserChild | undefined> {
    const [child] = await db.select().from(userChildren).where(eq(userChildren.id, id));
    return child ? this.decryptUserChild(child) : undefined;
  }

  async getUserChild(childId: number): Promise<UserChild | undefined> {
    const result = await db.select()
      .from(userChildren)
      .where(eq(userChildren.id, childId))
      .limit(1);
    return result[0];
  }

  async updateUserChild(childId: number, data: {
    childName?: string;
    childAge?: number | null;
    childNickname?: string | null;
  }): Promise<UserChild> {
    console.log('💾 [STORAGE] updateUserChild called with:', { childId, data });

    const updateData: Partial<InsertUserChild> = {};

    if (data.childName !== undefined) {
      updateData.childName = data.childName;
    }
    if (data.childAge !== undefined) {
      updateData.childAge = data.childAge;
    }
    if (data.childNickname !== undefined) {
      updateData.childNickname = data.childNickname;
    }

    const [updated] = await db.update(userChildren)
      .set(updateData)
      .where(eq(userChildren.id, childId))
      .returning();

    console.log('💾 [STORAGE] updateUserChild raw DB result:', updated);
    console.log('💾 [STORAGE] updateUserChild DB fields:', {
      id: updated?.id,
      childName: updated?.childName,
      childNickname: updated?.childNickname,
      childAge: updated?.childAge
    });

    return updated;
  }

  async deleteUserChild(id: number): Promise<void> {
    await db.delete(userChildren).where(eq(userChildren.id, id));
  }

  async createAdminUser(admin: InsertAdminUser): Promise<AdminUser> {
    const [newAdmin] = await db.insert(adminUsers).values(admin).returning();
    return newAdmin;
  }

  async getAdminUser(id: number): Promise<AdminUser | undefined> {
    const [admin] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
    return admin || undefined;
  }

  async getAdminUserByUsername(username: string): Promise<AdminUser | undefined> {
    const [admin] = await db.select().from(adminUsers).where(eq(adminUsers.username, username));
    return admin || undefined;
  }

  async createSystemLog(insertLog: InsertSystemLog): Promise<SystemLog> {
    const [log] = await db.insert(systemLogs).values(insertLog).returning();
    return log;
  }

  async getSystemLogs(limit: number = 100): Promise<SystemLog[]> {
    return await db.select().from(systemLogs).limit(limit);
  }

  // Helper methods for encryption/decryption of user configuration data
  // These methods handle both encrypted and legacy unencrypted data during migration
  private decryptUserBlockedTopic(topic: UserBlockedTopic): UserBlockedTopic {
    try {
      return {
        ...topic,
        parentPhone: this.safeDecrypt(topic.parentPhone),
        topicName: this.safeDecrypt(topic.topicName),
        topicDescription: topic.topicDescription ? this.safeDecrypt(topic.topicDescription) : null
      };
    } catch (error) {
      console.error('Failed to decrypt blocked topic:', error);
      // Return the original data if decryption fails (legacy unencrypted data)
      return topic;
    }
  }

  private decryptUserChild(child: UserChild): UserChild {
    try {
      return {
        ...child,
        parentPhone: this.safeDecrypt(child.parentPhone),
        childName: this.safeDecrypt(child.childName),
        childNickname: child.childNickname ? this.safeDecrypt(child.childNickname) : null
      };
    } catch (error) {
      console.error('Failed to decrypt user child:', error);
      // Return the original data if decryption fails (legacy unencrypted data)
      return child;
    }
  }

  // Safe decrypt that handles both encrypted and unencrypted data
  private safeDecrypt(data: string): string {
    if (!data) return data;

    // Handle deterministic encryption (det: prefix)
    if (data.startsWith('det:')) {
      try {
        return deterministicEncryptionService.decryptDeterministic(data);
      } catch (error) {
        console.warn('Deterministic decryption failed for data:', data.substring(0, 20) + '...');
        return data; // Return as-is if decryption fails
      }
    }

    // Handle standard encryption (enc: prefix)
    if (data.startsWith('enc:')) {
      try {
        return encryptionService.decrypt(data);
      } catch (error) {
        console.warn('Standard decryption failed for data:', data.substring(0, 20) + '...');
        return data; // Return as-is if decryption fails
      }
    }

    // Check if data looks encrypted with legacy format (no prefix, contains colon separator)
    if (data.includes(':') && data.length > 50) {
      try {
        return encryptionService.decrypt(data);
      } catch (error) {
        console.warn('Legacy decryption failed for data:', data.substring(0, 20) + '...');
        return data; // Return as-is if decryption fails
      }
    }

    // No prefix - return as-is (unencrypted data)
    return data;
  }

  // Consolidated relationship configuration methods
  async getRelationshipBlockedTopics(relationshipId: number): Promise<UserBlockedTopic[]> {
    const relationship = await this.getRelationship(relationshipId);
    if (!relationship) return [];

    // Safely decrypt phone numbers from relationship
    const parentAPhone = this.safeDecrypt(relationship.parentAPhone);
    const parentBPhone = relationship.parentBPhone === "TALKBACK"
      ? relationship.parentBPhone
      : this.safeDecrypt(relationship.parentBPhone);

    // Get blocked topics for both parents
    const [parentATopics, parentBTopics] = await Promise.all([
      this.getUserBlockedTopics(parentAPhone),
      parentBPhone === "TALKBACK" ? [] : this.getUserBlockedTopics(parentBPhone)
    ]);

    // Combine and deduplicate topics by name (case-insensitive)
    const allTopics = [...parentATopics, ...parentBTopics];
    const uniqueTopics = allTopics.filter((topic, index, array) => {
      return array.findIndex(t => t.topicName.toLowerCase() === topic.topicName.toLowerCase()) === index;
    });

    // Consolidated topics from both parents
    return uniqueTopics;
  }

  async getRelationshipChildren(relationshipId: number): Promise<UserChild[]> {
    const relationship = await this.getRelationship(relationshipId);
    if (!relationship) return [];

    // Safely decrypt phone numbers from relationship
    const parentAPhone = this.safeDecrypt(relationship.parentAPhone);
    const parentBPhone = relationship.parentBPhone === "TALKBACK"
      ? relationship.parentBPhone
      : this.safeDecrypt(relationship.parentBPhone);

    // Get children for both parents
    const [parentAChildren, parentBChildren] = await Promise.all([
      this.getUserChildren(parentAPhone),
      parentBPhone === "TALKBACK" ? [] : this.getUserChildren(parentBPhone)
    ]);

    // Combine and deduplicate children by name (case-insensitive)
    // getUserChildren returns objects with 'name' property (mapped from childName)
    const allChildren = [...parentAChildren, ...parentBChildren];
    const uniqueChildren = allChildren.filter((child, index, array) => {
      // Safety check: ensure child.name exists before comparison
      if (!child.name) return false;

      return array.findIndex(c => {
        if (!c.name) return false;
        return c.name.toLowerCase() === child.name.toLowerCase();
      }) === index;
    });

    // Consolidated children from both parents
    return uniqueChildren;
  }

  // Blocked messages operations for legal compliance
  async createBlockedMessage(messageData: InsertBlockedMessage): Promise<BlockedMessage> {
    const [blockedMessage] = await db.insert(blockedMessages).values(messageData).returning();
    return blockedMessage;
  }

  async getBlockedMessagesCount(): Promise<number> {
    const result = await db.execute(sql`SELECT COUNT(*) as count FROM blocked_messages`);
    return Array.isArray(result) ? parseInt(String(result[0]?.count)) || 0 : parseInt(String(result.rows?.[0]?.count)) || 0;
  }

  async getBlockedMessagesAnalytics(): Promise<{total: number, withRewrites: number, acceptedRewrites: number}> {
    const totalResult = await db.execute(sql`SELECT COUNT(*) as count FROM blocked_messages`);
    const rewritesResult = await db.execute(sql`SELECT COUNT(*) as count FROM blocked_messages WHERE moderation_type = 'block_with_rewrite'`);
    const acceptedResult = await db.execute(sql`SELECT COUNT(*) as count FROM blocked_messages WHERE was_accepted = true`);

    const getCount = (result: any) => {
      if (Array.isArray(result)) return parseInt(result[0]?.count) || 0;
      return parseInt(result.rows?.[0]?.count) || 0;
    };

    return {
      total: getCount(totalResult),
      withRewrites: getCount(rewritesResult),
      acceptedRewrites: getCount(acceptedResult)
    };
  }

  // Message search operations for legal interface
  async getMessagesByPhoneAndDateRange(phone: string, startDate: Date, endDate: Date): Promise<Message[]> {
    try {
      console.log(`🔍 Searching for messages for phone: ${phone} from ${startDate.toISOString()} to ${endDate.toISOString()}`);

      // Get encrypted version of the search phone
      const encryptedSearchPhone = deterministicEncryptionService.encryptDeterministic(phoneFormatToStore(phone));

      console.log(`📞 Searching for encrypted phone: [REDACTED]`);

      // First, find all relationships where this phone is a participant
      const relationshipsResult = await db.execute(sql`
        SELECT id FROM relationships 
        WHERE parent_a_phone = ${encryptedSearchPhone} 
           OR parent_b_phone = ${encryptedSearchPhone}
      `);

      const relationshipRows = Array.isArray(relationshipsResult) ? relationshipsResult : relationshipsResult.rows || [];
      const relationshipIds = relationshipRows.map((r: any) => r.id);

      console.log(`🔗 Found ${relationshipIds.length} relationships for phone [REDACTED]`);

      if (relationshipIds.length === 0) {
        console.log(`⚠️ No relationships found for phone [REDACTED]`);
        return [];
      }

      // Now get ALL messages in those relationships (including from SYSTEM_WELCOME, TALKBACK, etc.)
      const dbResult = await db.execute(sql`
        SELECT m.id,
               m.relationship_id,
               m.original_message,
               m.processed_message,
               m.status,
               m.moderation_action,
               m.timestamp_eastern,
               m.twilio_sid,
               m.sender_id,
               m.receiver_id,
               m.from_phone,
               m.to_phone
        FROM messages m
        WHERE m.relationship_id IN (${sql.raw(relationshipIds.join(','))})
          AND m.timestamp_eastern >= ${startDate.toISOString()}
          AND m.timestamp_eastern <= ${endDate.toISOString()}
          AND (m.status IS NULL OR m.status != 'block')
        ORDER BY m.timestamp_eastern DESC
      `);

      const uniqueResults = Array.isArray(dbResult) ? dbResult : dbResult.rows || [];

      console.log(`📨 Found ${uniqueResults.length} messages for phone ${phone}`);
      if (uniqueResults.length > 0) {
        console.log('First message sample:', {
          id: uniqueResults[0].id,
          from_phone: uniqueResults[0].from_phone,
          to_phone: uniqueResults[0].to_phone,
          timestamp: uniqueResults[0].timestamp_eastern,
          message: uniqueResults[0].original_message?.substring(0, 50) + '...'
        });
      }

      // Map to expected format - decrypt messages if they're encrypted
      // Note: ~not saved~ messages are kept here - filtering happens at the service layer based on role
      return uniqueResults.map((row: any) => {
        let originalMessage = row.original_message;
        let finalMessage = row.processed_message || row.original_message;

        // Decrypt encrypted messages (they start with encryption prefixes)
        if (originalMessage && (originalMessage.startsWith('det:') || originalMessage.startsWith('enc:'))) {
          try {
            originalMessage = encryptionService.decrypt(originalMessage);
          } catch (error) {
            console.warn(`Could not decrypt original message for ID ${row.id}:`, (error as Error).message);
            originalMessage = '[Encrypted Message]';
          }
        }

        if (finalMessage && (finalMessage.startsWith('det:') || finalMessage.startsWith('enc:'))) {
          try {
            finalMessage = encryptionService.decrypt(finalMessage);
          } catch (error) {
            console.warn(`Could not decrypt final message for ID ${row.id}:`, (error as Error).message);
            finalMessage = '[Encrypted Message]';
          }
        }

        // Decrypt phone numbers if they're encrypted - handle TALKBACK and SYSTEM_WELCOME specially
        let fromPhone = row.from_phone;
        let toPhone = row.to_phone;

        // Handle fromPhone decryption
        if (fromPhone === 'TALKBACK' || fromPhone === 'SYSTEM_WELCOME') {
          // Keep as-is
        } else if (fromPhone && (fromPhone.startsWith('det:') || fromPhone.startsWith('enc:'))) {
          try {
            fromPhone = deterministicEncryptionService.decryptDeterministic(fromPhone);
          } catch (error) {
            console.warn(`Could not decrypt sender phone for message ID ${row.id}:`, (error as Error).message);
            fromPhone = 'Hidden';
          }
        }

        // Handle toPhone decryption
        if (toPhone === 'TALKBACK' || toPhone === 'SYSTEM_WELCOME') {
          // Keep as-is
        } else if (toPhone && (toPhone.startsWith('det:') || toPhone.startsWith('enc:'))) {
          try {
            toPhone = deterministicEncryptionService.decryptDeterministic(toPhone);
          } catch (error) {
            console.warn(`Could not decrypt receiver phone for message ID ${row.id}:`, (error as Error).message);
            toPhone = 'Hidden';
          }
        }

        return {
          id: row.id,
          relationshipId: row.relationship_id,
          senderId: row.sender_id,
          receiverId: row.receiver_id,
          fromPhone,
          toPhone,
          originalMessage,
          finalMessage,
          moderationAction: row.moderation_action || 'pass',
          timestampEastern: row.timestamp_eastern,
          twilioMessageId: row.twilio_sid,
          deliveryStatus: row.status || 'sent',
          errorCode: null,
          errorMessage: null,
          statusUpdatedAt: row.timestamp_eastern
        };
      });
    } catch (error) {
      console.error('Error getting messages by phone and date range:', error);
      return [];
    }
  }

  async getMessagesByUserIdAndDateRange(userId: number, startDate: Date, endDate: Date): Promise<Message[]> {
    try {
      console.log(`🔍 Searching for messages for user ID: ${userId} from ${startDate.toISOString()} to ${endDate.toISOString()}`);

      // Search for messages where user is either sender or receiver
      const result = await db.execute(sql`
        SELECT m.id,
               m.relationship_id,
               m.sender_id,
               m.receiver_id,
               m.original_message,
               m.processed_message,
               m.status,
               m.moderation_action,
               m.timestamp_eastern,
               m.twilio_sid,
               m.from_phone,
               m.to_phone
        FROM messages m
        WHERE (m.sender_id = ${userId} OR m.receiver_id = ${userId})
          AND m.timestamp_eastern >= ${startDate.toISOString()}
          AND m.timestamp_eastern <= ${endDate.toISOString()}
          AND (m.status IS NULL OR m.status != 'block')
        ORDER BY m.timestamp_eastern DESC
      `);

      const rows = Array.isArray(result) ? result : result.rows || [];

      console.log(`📨 Found ${rows.length} messages for user ID ${userId}`);

      // Map to expected format - decrypt messages and phone numbers if they're encrypted
      // Note: ~not saved~ messages are kept here - filtering happens at the service layer based on role
      return rows.map((row: any) => {
        let originalMessage = row.original_message;
        let finalMessage = row.processed_message || row.original_message;

        // Decrypt encrypted messages (they start with encryption prefixes)
        if (originalMessage && (originalMessage.startsWith('det:') || originalMessage.startsWith('enc:'))) {
          try {
            originalMessage = encryptionService.decrypt(originalMessage);
          } catch (error) {
            console.warn(`Could not decrypt original message for ID ${row.id}:`, (error as Error).message);
            originalMessage = '[Encrypted Message]';
          }
        }

        if (finalMessage && (finalMessage.startsWith('det:') || finalMessage.startsWith('enc:'))) {
          try {
            finalMessage = encryptionService.decrypt(finalMessage);
          } catch (error) {
            console.warn(`Could not decrypt final message for ID ${row.id}:`, (error as Error).message);
            finalMessage = '[Encrypted Message]';
          }
        }

        // Decrypt phone numbers if they're encrypted
        let fromPhone = row.from_phone;
        let toPhone = row.to_phone;

        if (fromPhone && (fromPhone.startsWith('det:') || fromPhone.startsWith('enc:'))) {
          try {
            fromPhone = deterministicEncryptionService.decryptDeterministic(fromPhone);
          } catch (error) {
            console.warn(`Could not decrypt from_phone for message ID ${row.id}:`, (error as Error).message);
            fromPhone = 'Hidden';
          }
        }

        if (toPhone && toPhone !== 'TALKBACK' && (toPhone.startsWith('det:') || toPhone.startsWith('enc:'))) {
          try {
            toPhone = deterministicEncryptionService.decryptDeterministic(toPhone);
          } catch (error) {
            console.warn(`Could not decrypt to_phone for message ID ${row.id}:`, (error as Error).message);
            toPhone = 'Hidden';
          }
        }

        return {
          id: row.id,
          relationshipId: row.relationship_id,
          senderId: row.sender_id,
          receiverId: row.receiver_id,
          fromPhone,
          toPhone,
          originalMessage,
          finalMessage,
          moderationAction: row.moderation_action || 'pass',
          timestampEastern: row.timestamp_eastern,
          twilioMessageId: row.twilio_sid,
          deliveryStatus: row.status || 'sent',
          errorCode: null,
          errorMessage: null,
          statusUpdatedAt: row.timestamp_eastern
        };
      });
    } catch (error) {
      console.error('Error getting messages by user ID and date range:', error);
      return [];
    }
  }

  async getAllPhoneNumbers(): Promise<{phone: string, displayName: string, relationshipId: number}[]> {
    try {
      // Get all users with messages (excluding system users) and their relationships
      const result = await db.execute(sql`
        SELECT DISTINCT
          u.id,
          u.phone_number,
          m.relationship_id,
          r.proxy_number
        FROM users u
        JOIN messages m ON (u.id = m.sender_id OR u.id = m.receiver_id)
        LEFT JOIN relationships r ON m.relationship_id = r.id
        WHERE u.phone_number IS NOT NULL
          AND u.phone_number NOT IN ('TALKBACK', 'SYSTEM_WELCOME')
          AND r.proxy_number IS NOT NULL
        ORDER BY u.phone_number, r.proxy_number
      `);

      const phoneNumbers: {phone: string, displayName: string, relationshipId: number}[] = [];
      const rows = Array.isArray(result) ? result : result.rows || [];
      const seenNormalizedPhones = new Set<string>();

      rows.forEach((row: any) => {
        let rawPhone = row.phone_number;
        const relationshipId = row.relationship_id || 0;
        const proxyNumber = row.proxy_number;

        // Decrypt the phone number if it's encrypted
        if (rawPhone && (rawPhone.startsWith('det:') || rawPhone.startsWith('enc:'))) {
          try {
            rawPhone = deterministicEncryptionService.decryptDeterministic(rawPhone);
          } catch (error) {
            console.warn(`Could not decrypt phone number for user ID ${row.id}:`, (error as Error).message);
            return; // Skip this phone number
          }
        }

        const normalizedPhone = phoneFormatToStore(rawPhone);

        // Create a unique key for phone+proxy combination
        const phoneProxyKey = `${normalizedPhone}-${proxyNumber}`;

        if (!seenNormalizedPhones.has(phoneProxyKey)) {
          seenNormalizedPhones.add(phoneProxyKey);
          const formattedPhone = phoneFormatToDisplay(normalizedPhone);

          phoneNumbers.push({
            phone: normalizedPhone,
            displayName: `${formattedPhone}`,
            relationshipId: relationshipId
          });
        }
      });

      console.log(`📞 Found ${phoneNumbers.length} unique real phone numbers for message search`);
      return phoneNumbers;
    } catch (error) {
      console.error('Error getting phone numbers:', error);
      return [];
    }
  }

  // User portal authentication methods
  async createUserOtp(otp: InsertUserOtp): Promise<UserOtp> {
    // Clean up expired OTPs for this phone number first
    await db.delete(userOtps)
      .where(and(
        eq(userOtps.phoneNumber, otp.phoneNumber),
        lt(userOtps.expiresAt, new Date())
      ));

    const [created] = await db.insert(userOtps).values(otp).returning();
    return created;
  }

  async verifyUserOtp(phoneNumber: string, otpCode: string): Promise<boolean> {
    const [otp] = await db.select().from(userOtps)
      .where(and(
        eq(userOtps.phoneNumber, phoneNumber),
        eq(userOtps.otpCode, otpCode),
        eq(userOtps.isUsed, false),
        gte(userOtps.expiresAt, new Date())
      ));

    if (!otp) {
      return false;
    }

    // Mark OTP as used
    await db.update(userOtps)
      .set({ isUsed: true })
      .where(eq(userOtps.id, otp.id));

    return true;
  }

  async hasActiveRelationship(phoneNumber: string): Promise<boolean> {
    try {
      // Get all active relationships
      const activeRelationships = await db.select()
        .from(relationships)
        .where(isNull(relationships.endedAt));

      // Check each relationship for matching phone numbers (both encrypted and plain text)
      for (const relationship of activeRelationships) {
        const parentAPhone = relationship.parentAPhone;
        const parentBPhone = relationship.parentBPhone;

        // Try to decrypt phone numbers if they appear to be encrypted
        let decryptedParentA = parentAPhone;
        let decryptedParentB = parentBPhone;

        try {
          // Only attempt decryption if it looks like encrypted data (deterministic format)
          if (parentAPhone && (parentAPhone.startsWith('det:') || parentAPhone.startsWith('enc:'))) {
            decryptedParentA = deterministicEncryptionService.decryptDeterministic(parentAPhone);
          }
          if (parentBPhone && parentBPhone !== 'TALKBACK' && (parentBPhone.startsWith('det:') || parentBPhone.startsWith('enc:'))) {
            decryptedParentB = deterministicEncryptionService.decryptDeterministic(parentBPhone);
          }
        } catch (decryptError) {
          // If decryption fails, use original values
          decryptedParentA = parentAPhone;
          decryptedParentB = parentBPhone;
        }

        // Check if phone matches any parent (plain text or decrypted)
        if (phoneNumber === decryptedParentA || phoneNumber === decryptedParentB ||
            phoneNumber === parentAPhone || phoneNumber === parentBPhone) {
          return true;
        }
      }

      return false;
    } catch (error) {
      console.error('Error checking active relationship:', error);
      return false;
    }
  }

  async getRelationshipByPhoneNumber(phoneNumber: string): Promise<Relationship | undefined> {
    try {
      // Get all active relationships
      const activeRelationships = await db.select()
        .from(relationships)
        .where(isNull(relationships.endedAt));

      // Check each relationship for matching phone numbers (both encrypted and plain text)
      for (const relationship of activeRelationships) {
        const parentAPhone = relationship.parentAPhone;
        const parentBPhone = relationship.parentBPhone;

        // Try to decrypt phone numbers if they appear to be encrypted
        let decryptedParentA = parentAPhone;
        let decryptedParentB = parentBPhone;

        try {
          // Only attempt decryption if it looks like encrypted data (deterministic format)
          if (parentAPhone && (parentAPhone.startsWith('det:') || parentAPhone.startsWith('enc:'))) {
            decryptedParentA = deterministicEncryptionService.decryptDeterministic(parentAPhone);
          }
          if (parentBPhone && parentBPhone !== 'TALKBACK' && (parentBPhone.startsWith('det:') || parentBPhone.startsWith('enc:'))) {
            decryptedParentB = deterministicEncryptionService.decryptDeterministic(parentBPhone);
          }
        } catch (decryptError) {
          // If decryption fails, use original values
          decryptedParentA = parentAPhone;
          decryptedParentB = parentBPhone;
        }

        // Check if phone matches any parent (plain text or decrypted)
        if (phoneNumber === decryptedParentA || phoneNumber === decryptedParentB ||
            phoneNumber === parentAPhone || phoneNumber === parentBPhone) {
          return relationship;
        }
      }

      return undefined;
    } catch (error) {
      console.error('Error getting relationship by phone number:', error);
      return undefined;
    }
  }

  // User Profile Operations
  async createUserProfile(profile: InsertUserProfile): Promise<UserProfile> {
    try {
      // Use deterministic encryption for phone number to enable lookups
      const encryptedPhoneNumber = deterministicEncryptionService.encryptDeterministic(profile.phoneNumber);

      const [newProfile] = await db.insert(userProfiles).values({
        ...profile,
        phoneNumber: encryptedPhoneNumber,
      }).returning();

      // Decrypt phone number for return
      return {
        ...newProfile,
        phoneNumber: deterministicEncryptionService.decryptDeterministic(newProfile.phoneNumber)
      };
    } catch (error) {
      console.error('Error creating user profile:', error);
      throw error;
    }
  }

  async getUserProfile(phoneNumber: string): Promise<UserProfile | undefined> {
    try {
      // Use deterministic encryption for consistent lookups
      const encryptedPhoneNumber = deterministicEncryptionService.encryptDeterministic(phoneNumber);

      const profile = await db.select()
        .from(userProfiles)
        .where(eq(userProfiles.phoneNumber, encryptedPhoneNumber))
        .then(results => results[0]);

      if (!profile) return undefined;

      // Decrypt phone number using deterministic encryption
      return {
        ...profile,
        phoneNumber: deterministicEncryptionService.decryptDeterministic(profile.phoneNumber)
      };
    } catch (error) {
      console.error('Error getting user profile:', error);
      return undefined;
    }
  }

  async updateUserProfile(phoneNumber: string, updates: UpdateUserProfile): Promise<void> {
    try {
      // Use deterministic encryption for consistent lookups
      const encryptedPhoneNumber = deterministicEncryptionService.encryptDeterministic(phoneNumber);

      const result = await db.update(userProfiles)
        .set({
          ...updates,
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.phoneNumber, encryptedPhoneNumber))
        .returning();

      if (result.length === 0) {
        throw new Error('User profile not found');
      }
    } catch (error) {
      console.error('Error updating user profile:', error);
      throw error;
    }
  }

  async getUserProfileById(id: number): Promise<UserProfile | undefined> {
    try {
      const profile = await db.select()
        .from(userProfiles)
        .where(eq(userProfiles.id, id))
        .then(results => results[0]);

      if (!profile) return undefined;

      // Decrypt phone number using deterministic encryption
      return {
        ...profile,
        phoneNumber: deterministicEncryptionService.decryptDeterministic(profile.phoneNumber)
      };
    } catch (error) {
      console.error('Error getting user profile by ID:', error);
      return undefined;
    }
  }

  async getAllUserProfiles(): Promise<UserProfile[]> {
    try {
      const profiles = await db.select().from(userProfiles).orderBy(userProfiles.createdAt);

      // Decrypt phone numbers using deterministic encryption
      return profiles.map(profile => ({
        ...profile,
        phoneNumber: deterministicEncryptionService.decryptDeterministic(profile.phoneNumber)
      }));
    } catch (error) {
      console.error('Error getting all user profiles:', error);
      return [];
    }
  }

  // Helper method to ensure a user profile exists for a phone number
  private async ensureUserProfileForPhone(rawOrEncryptedPhone: string): Promise<void> {
    try {
      // Skip empty values or TALKBACK
      if (!rawOrEncryptedPhone || rawOrEncryptedPhone === 'TALKBACK') {
        return;
      }

      let normalizedPhone: string;

      // Handle both encrypted and plaintext inputs
      if (rawOrEncryptedPhone.startsWith('det:')) {
        // Phone is deterministically encrypted, decrypt it first
        try {
          const decryptedPhone = deterministicEncryptionService.decryptDeterministic(rawOrEncryptedPhone);
          normalizedPhone = phoneFormatToStore(decryptedPhone);
        } catch (decryptError) {
          console.warn(`Failed to decrypt det: phone number for profile creation: ${rawOrEncryptedPhone.substring(0, 20)}...`);
          return; // Skip if we can't decrypt
        }
      } else if (rawOrEncryptedPhone.startsWith('enc:')) {
        // Phone is symmetrically encrypted, decrypt it first
        try {
          const decryptedPhone = encryptionService.decrypt(rawOrEncryptedPhone);
          normalizedPhone = phoneFormatToStore(decryptedPhone);
        } catch (decryptError) {
          console.warn(`Failed to decrypt enc: phone number for profile creation: ${rawOrEncryptedPhone.substring(0, 20)}...`);
          return; // Skip if we can't decrypt
        }
      } else {
        // Phone is plaintext, normalize it
        normalizedPhone = phoneFormatToStore(rawOrEncryptedPhone);
      }

      // Skip if normalization failed
      if (!normalizedPhone) {
        return;
      }

      // Check if profile already exists
      const existingProfile = await this.getUserProfile(normalizedPhone);
      if (existingProfile) {
        return; // Profile already exists
      }

      // Create new user profile with default values
      const newProfile: InsertUserProfile = {
        phoneNumber: normalizedPhone,
        acceptsMediaContent: true, // Default value
        displayName: null,
        attorneyId: null
      };

      await this.createUserProfile(newProfile);
      console.log(`✅ Created user profile for phone: ${normalizedPhone.substring(0, 3)}***`);

    } catch (error) {
      console.error('Error ensuring user profile exists:', error);
      // Don't throw - this is a helper operation that shouldn't break the main flow
    }
  }

  // Backfill utility to create missing user profiles for existing relationships
  async backfillUserProfiles(): Promise<{created: number, skipped: number, errors: number}> {
    const results = { created: 0, skipped: 0, errors: 0 };

    try {
      console.log('🔄 Starting user profile backfill for existing relationships...');

      // Get all relationships
      const allRelationships = await this.getRelationships();
      console.log(`📊 Found ${allRelationships.length} total relationships`);

      // Extract unique phone numbers
      const phoneNumbers = new Set<string>();

      for (const relationship of allRelationships) {
        // Add parent A phone
        if (relationship.parentAPhone) {
          phoneNumbers.add(relationship.parentAPhone);
        }

        // Add parent B phone (excluding TALKBACK)
        if (relationship.parentBPhone && relationship.parentBPhone !== 'TALKBACK') {
          phoneNumbers.add(relationship.parentBPhone);
        }
      }

      console.log(`📞 Found ${phoneNumbers.size} unique phone numbers in relationships`);

      // Process each phone number
      for (const phoneNumber of Array.from(phoneNumbers)) {
        try {
          let normalizedPhone: string;

          // Handle encrypted phone numbers
          if (phoneNumber.startsWith('det:') || phoneNumber.startsWith('enc:')) {
            try {
              const decryptedPhone = deterministicEncryptionService.decryptDeterministic(phoneNumber);
              normalizedPhone = phoneFormatToStore(decryptedPhone);
            } catch (decryptError) {
              console.warn(`⚠️ Failed to decrypt phone number: ${phoneNumber.substring(0, 20)}...`);
              results.errors++;
              continue;
            }
          } else {
            normalizedPhone = phoneFormatToStore(phoneNumber);
          }

          if (!normalizedPhone) {
            console.warn(`⚠️ Failed to normalize phone number: ${phoneNumber}`);
            results.errors++;
            continue;
          }

          // Check if profile already exists
          const existingProfile = await this.getUserProfile(normalizedPhone);
          if (existingProfile) {
            results.skipped++;
            continue;
          }

          // Create new user profile
          const newProfile: InsertUserProfile = {
            phoneNumber: normalizedPhone,
            acceptsMediaContent: true,
            displayName: null,
            attorneyId: null
          };

          await this.createUserProfile(newProfile);
          console.log(`✅ Created backfill profile for: ${normalizedPhone.substring(0, 3)}***`);
          results.created++;

        } catch (error) {
          console.error(`❌ Error processing phone number ${phoneNumber.substring(0, 10)}:`, error);
          results.errors++;
        }
      }

      console.log(`🎉 Backfill completed: ${results.created} created, ${results.skipped} skipped, ${results.errors} errors`);
      return results;

    } catch (error) {
      console.error('❌ Error in backfillUserProfiles:', error);
      throw error;
    }
  }

  // Lawyer operations implementation
  async getAllLawyers(): Promise<Lawyer[]> {
    try {
      const lawyersList = await db.select().from(lawyers).orderBy(lawyers.name);
      return lawyersList;
    } catch (error) {
      console.error('Error getting all lawyers:', error);
      return [];
    }
  }

  async getLawyerById(id: number): Promise<Lawyer | undefined> {
    try {
      const lawyer = await db.select()
        .from(lawyers)
        .where(eq(lawyers.id, id))
        .then(results => results[0]);

      return lawyer;
    } catch (error) {
      console.error('Error getting lawyer by ID:', error);
      return undefined;
    }
  }

  async getLawyerByPhone(cellPhone: string): Promise<Lawyer | undefined> {
    try {
      const lawyer = await db.select()
        .from(lawyers)
        .where(eq(lawyers.cellPhone, cellPhone))
        .then(results => results[0]);

      return lawyer;
    } catch (error) {
      console.error('Error getting lawyer by phone:', error);
      return undefined;
    }
  }

  async createLawyer(lawyerData: any): Promise<Lawyer> {
    try {
      const [newLawyer] = await db.insert(lawyers)
        .values({
          name: lawyerData.name,
          city: lawyerData.city,
          state: lawyerData.state,
          cellPhone: lawyerData.cellPhone,
          alternatePhone: lawyerData.alternatePhone || null,
          smsAcknowledged: lawyerData.smsAcknowledged || false
        })
        .returning();

      return newLawyer;
    } catch (error) {
      console.error('Error creating lawyer:', error);
      throw error;
    }
  }

  // Proxy number operations implementation
  async getAllProxyNumbers(): Promise<ProxyNumber[]> {
    try {
      const proxyNumbersList = await db.select().from(proxyNumbers).orderBy(proxyNumbers.createdAt);
      return proxyNumbersList;
    } catch (error) {
      console.error('Error getting all proxy numbers:', error);
      return [];
    }
  }

  async getActiveProxyNumbers(): Promise<ProxyNumber[]> {
    try {
      const activeProxyNumbers = await db.select()
        .from(proxyNumbers)
        .where(eq(proxyNumbers.isActive, true))
        .orderBy(proxyNumbers.isProduction, proxyNumbers.createdAt);
      return activeProxyNumbers;
    } catch (error) {
      console.error('Error getting active proxy numbers:', error);
      return [];
    }
  }

  async getProxyNumberById(id: number): Promise<ProxyNumber | undefined> {
    try {
      const proxyNumber = await db.select()
        .from(proxyNumbers)
        .where(eq(proxyNumbers.id, id))
        .then(results => results[0]);

      return proxyNumber;
    } catch (error) {
      console.error('Error getting proxy number by ID:', error);
      return undefined;
    }
  }

  async createProxyNumber(proxyNumberData: InsertProxyNumber): Promise<ProxyNumber> {
    try {
      const [newProxyNumber] = await db.insert(proxyNumbers)
        .values(proxyNumberData)
        .returning();

      return newProxyNumber;
    } catch (error) {
      console.error('Error creating proxy number:', error);
      throw error;
    }
  }

  // Moderation Settings Methods
  async getModerationSettings(parentPhone: string): Promise<ModerationSettings | null> {
    try {
      const normalizedPhone = deterministicEncryptionService.encryptDeterministic(parentPhone);

      const [settings] = await db
        .select()
        .from(moderationSettings)
        .where(eq(moderationSettings.parentPhone, normalizedPhone))
        .limit(1);

      if (!settings) {
        return null;
      }

      return {
        ...settings,
        parentPhone: deterministicEncryptionService.decryptDeterministic(settings.parentPhone)
      };
    } catch (error) {
      console.error('Error getting moderation settings:', error);
      throw error;
    }
  }

  async createModerationSettings(data: InsertModerationSettings): Promise<ModerationSettings> {
    try {
      const encryptedPhone = deterministicEncryptionService.encryptDeterministic(data.parentPhone);

      const [newSettings] = await db
        .insert(moderationSettings)
        .values({
          ...data,
          parentPhone: encryptedPhone
        })
        .returning();

      return {
        ...newSettings,
        parentPhone: deterministicEncryptionService.decryptDeterministic(newSettings.parentPhone)
      };
    } catch (error) {
      console.error('Error creating moderation settings:', error);
      throw error;
    }
  }

  async updateModerationSettings(parentPhone: string, data: UpdateModerationSettings): Promise<ModerationSettings> {
    try {
      const normalizedPhone = deterministicEncryptionService.encryptDeterministic(parentPhone);

      const [updated] = await db
        .update(moderationSettings)
        .set({
          ...data,
          updatedAt: new Date()
        })
        .where(eq(moderationSettings.parentPhone, normalizedPhone))
        .returning();

      if (!updated) {
        throw new Error('Moderation settings not found');
      }

      return {
        ...updated,
        parentPhone: deterministicEncryptionService.decryptDeterministic(updated.parentPhone)
      };
    } catch (error) {
      console.error('Error updating moderation settings:', error);
      throw error;
    }
  }

  async getOrCreateModerationSettings(parentPhone: string): Promise<ModerationSettings> {
    try {
      let settings = await this.getModerationSettings(parentPhone);

      if (!settings) {
        // Create default settings
        settings = await this.createModerationSettings({
          parentPhone,
          focusChildrenOnly: false,
          allowPersonalRelationship: true,
          profanitySetting: 'dont-allow',
          profanityStrictness: 'avoid-all',
          kindnessSetting: 'nice'
        });
      }

      return settings;
    } catch (error) {
      console.error('Error getting or creating moderation settings:', error);
      throw error;
    }
  }
}

export const storage = new DatabaseStorage();