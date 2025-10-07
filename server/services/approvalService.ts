import { storage } from '../storage';
import { twilioService } from './twilio';
import { encryptionService } from './encryption';
import { deterministicEncryptionService } from './deterministicEncryption';
import { InsertPendingApproval, PendingApproval } from '@shared/schema';
import { db } from '../db';
import { blockedMessages } from '@shared/schema';
import { eq, desc } from 'drizzle-orm';
import crypto from 'crypto';

/**
 * SecureApprovalService - Ensures no message is sent without explicit human approval
 * 
 * Legal Protection Features:
 * 1. Immutable approval tokens - cannot be tampered with after creation
 * 2. Exact text preservation - the approved text is guaranteed to be sent
 * 3. No AI intervention after approval - direct message sending without further processing
 * 4. Audit trail - complete logging of approval process
 */
export class SecureApprovalService {

  /**
   * Create a pending approval for a rewritten message
   * This stores the exact AI-suggested text that will be sent if approved
   */
  async createPendingApproval(
    relationshipId: number,
    fromPhone: string,
    toPhone: string,
    originalMessage: string,
    suggestedRewrite: string,
    moderationReason: string,
    messageId?: number
  ): Promise<{ approvalId: number; approvalToken: string }> {

    // Generate cryptographically secure approval token
    const approvalToken = this.generateSecureToken();

    // Set expiration to 24 hours from now
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    // Create pending approval with encrypted data
    const pendingApproval: InsertPendingApproval = {
      relationshipId,
      messageId,
      fromPhone: deterministicEncryptionService.encryptDeterministic(fromPhone),
      toPhone: deterministicEncryptionService.encryptDeterministic(toPhone),
      originalMessage: encryptionService.encrypt(originalMessage),
      suggestedRewrite: encryptionService.encrypt(suggestedRewrite), // IMMUTABLE once stored
      moderationReason,
      approvalToken,
      expiresAt
    };

    const approval = await storage.createPendingApproval(pendingApproval);

    console.log(`🔐 SECURE APPROVAL: Created pending approval ${approval.id} with token ${approvalToken.substring(0, 8)}...`);

    return {
      approvalId: approval.id,
      approvalToken
    };
  }

  /**
   * Send approval request to the sender
   * This notifies them they need to approve the rewritten message
   */
  async sendApprovalRequest(
    senderPhone: string,
    originalMessage: string,
    suggestedRewrite: string,
    approvalToken: string
  ): Promise<void> {

    // Z approval system - no URL needed

    const approvalMessage = `SayWell: Msg blocked. Suggested rewrite: "${suggestedRewrite}". To send this message reply with Z`;

    await twilioService.sendSMS(senderPhone, approvalMessage);

    console.log(`📱 APPROVAL REQUEST: Sent approval request to ${senderPhone}`);
  }

  /**
   * Process approval decision (approve/reject)
   * This is the critical security function that sends the EXACT approved text
   */
  async processApproval(
    approvalToken: string,
    decision: 'approve' | 'reject'
  ): Promise<{ success: boolean; message: string }> {

    // Get the pending approval
    const approval = await storage.getPendingApprovalByToken(approvalToken);

    if (!approval) {
      return { success: false, message: 'Invalid or expired approval token' };
    }

    if (approval.status !== 'pending') {
      return { success: false, message: 'This approval has already been processed' };
    }

    if (new Date() > approval.expiresAt) {
      await storage.updatePendingApprovalStatus(approval.id, 'expired');
      return { success: false, message: 'Approval token has expired' };
    }

    // Decrypt the stored data
    const fromPhone = deterministicEncryptionService.decryptDeterministic(approval.fromPhone);
    const toPhone = deterministicEncryptionService.decryptDeterministic(approval.toPhone);
    const originalMessage = encryptionService.decrypt(approval.originalMessage);
    const approvedText = encryptionService.decrypt(approval.suggestedRewrite); // EXACT text to send

    if (decision === 'approve') {
      // CRITICAL SECURITY: Send the EXACT approved text without any AI intervention
      try {
        console.log(`🔒 SECURE SEND: Sending approved message without AI modification`);
        console.log(`   From: ${fromPhone}`);
        console.log(`   To: ${toPhone}`);
        console.log(`   Approved Text: "${approvedText}"`);

        // Handle TalkBack mode vs real co-parent
        if (toPhone === 'TALKBACK') {
          console.log(`🤖 TALKBACK MODE: Message approved for AI Parent B processing`);
          // Don't send SMS to TALKBACK - it will generate a response instead
          // The approved message will be processed by TalkBack in the webhook flow
        } else {
          // Send the exact approved text to real co-parent - NO AI PROCESSING
          await twilioService.sendSMS(toPhone, approvedText);
        }

        // Update approval status
        await storage.updatePendingApprovalStatus(approval.id, 'approved');

        // Update blocked message to mark as accepted (privacy enhancement)
        // Find and update the blocked message entry to show acceptance for anonymity
        await this.updateBlockedMessageAcceptance(originalMessage, true);

        // Update the original message record to mark it as approved to send
        if (approval.messageId) {
          // Update message status to 'approvedToSend' since we successfully delivered the approved message
          await storage.updateMessageApprovalStatus(
            approval.messageId!,
            'approvedToSend',
            new Date()
          );
          console.log(`✅ Updated existing message ${approval.messageId} to approvedToSend status after successful delivery`);
        } else {
          console.warn(`⚠️ No messageId found in approval ${approval.id} - this should not happen with new approvals`);
        }

        // Generate TalkBack response if in TalkBack mode
        if (toPhone === 'TALKBACK') {
          // Get relationship details for TalkBack response
          const relationship = await storage.getRelationship(approval.relationshipId);
          if (relationship && relationship.isTalkBackMode) {
            try {
              // Get conversation history and user context for TalkBack
              const recentMessages = await storage.getMessagesByRelationship(relationship.id);
              const conversationHistory = recentMessages.slice(-10).map(msg => {
                const senderLabel = msg.fromPhone === fromPhone ? 'Parent A' : 'Parent B';
                return `${senderLabel}: ${msg.finalMessage || msg.originalMessage}`;
              }).reverse();

              const relationshipChildren = await storage.getRelationshipChildren(relationship.id);
              const userContext = { 
                children: relationshipChildren.map(child => ({ 
                  name: child.childName, 
                  age: child.childAge || 0 
                })), 
                blockedTopics: [] 
              };

              // Generate AI response to the approved message
              const { openaiService } = await import('./openai');
              const aiResponse = await openaiService.generateTalkBackResponse(
                approvedText,
                conversationHistory,
                userContext
              );

              // First, send the approved message with "YouSaid:" prefix so user knows it's their outbound message
              await twilioService.sendSMS(fromPhone, `YouSaid: ${approvedText}`);
              console.log(`✅ APPROVED MESSAGE echoed to sender: "YouSaid: ${approvedText}"`);

              // Add delay to ensure proper message ordering
              await new Promise(resolve => setTimeout(resolve, 2000));

              // Then send TalkBack response
              await twilioService.sendSMS(fromPhone, aiResponse);
              console.log(`🤖 AI Parent B response sent: "${aiResponse}"`);

              // Log TalkBack response to message table with encryption
              await storage.createMessage({
                relationshipId: approval.relationshipId,
                fromPhone: 'TALKBACK', // AI response comes from TalkBack
                toPhone: fromPhone, // Sent back to original sender
                originalMessage: aiResponse, // Save TalkBack responses for conversation history
                finalMessage: aiResponse,
                moderationAction: 'pass', // TalkBack responses don't need moderation
                twilioMessageId: null // Will be updated by Twilio webhook if needed
              });
              console.log(`✅ TalkBack response logged to message table with encryption`);
            } catch (error) {
              console.error('❌ TalkBack response generation failed:', error);
              // Still send the approved message with "YouSaid:" prefix even if TalkBack fails
              await twilioService.sendSMS(fromPhone, `YouSaid: ${approvedText}`);
              console.log(`✅ APPROVED MESSAGE echoed to sender (TalkBack failed): "YouSaid: ${approvedText}"`);
            }
          }
        } else {
          // Notify sender of successful delivery to real co-parent with "YouSaid:" prefix
          await twilioService.sendSMS(
            fromPhone,
            `YouSaid: ${approvedText}`
          );
        }

        console.log(`✅ SECURE DELIVERY: Message successfully sent and logged`);

        return { 
          success: true, 
          message: 'Message approved and sent successfully' 
        };

      } catch (error) {
        console.error('❌ SECURE SEND FAILED:', error);
        return { 
          success: false, 
          message: 'Failed to send approved message' 
        };
      }

    } else {
      // Message rejected
      await storage.updatePendingApprovalStatus(approval.id, 'rejected');

      // Notify sender
      await twilioService.sendSMS(
        fromPhone,
        `SayWell: You rejected the suggested message. Your original message was not sent: "${originalMessage}"`
      );

      console.log(`🚫 MESSAGE REJECTED: User rejected the suggested rewrite`);

      return { 
        success: true, 
        message: 'Message approval rejected' 
      };
    }
  }

  /**
   * Generate cryptographically secure approval token
   */
  private generateSecureToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Update blocked message acceptance status and enhance privacy for accepted rewrites
   * When a rewrite is accepted, change the suggested rewrite to "Not saved for anonymity"
   */
  private async updateBlockedMessageAcceptance(originalMessage: string, wasAccepted: boolean): Promise<void> {
    try {
      // Find the blocked message entry by attempted message content
      const blockedMessagesList = await db.select()
        .from(blockedMessages)
        .where(eq(blockedMessages.attemptedMessage, originalMessage))
        .orderBy(desc(blockedMessages.createdAt))
        .limit(1);

      if (blockedMessagesList.length > 0) {
        const blockedMessage = blockedMessagesList[0];

        // Update the blocked message with acceptance status and privacy enhancement
        await db.update(blockedMessages)
          .set({
            wasAccepted: wasAccepted,
            // Privacy enhancement: Replace actual rewrite with anonymity message for accepted rewrites
            suggestedRewrite: wasAccepted ? "Not saved for anonymity" : blockedMessage.suggestedRewrite
          })
          .where(eq(blockedMessages.id, blockedMessage.id));

        console.log(`🔒 PRIVACY ENHANCED: Blocked message updated - acceptance: ${wasAccepted}, rewrite: ${wasAccepted ? '"Not saved for anonymity"' : 'preserved'}`);
      }
    } catch (error) {
      console.error('❌ Failed to update blocked message acceptance:', error);
    }
  }

  /**
   * Invalidate pending approvals for a phone number due to interleaved messages
   * When a user sends any message other than "Z" or "z", forget their pending approvals
   */
  async invalidatePendingApprovals(phoneNumber: string): Promise<void> {
    const encryptedPhone = deterministicEncryptionService.encryptDeterministic(phoneNumber);

    // Find all pending approvals for this phone number
    const pendingApprovals = await storage.getPendingApprovalsByPhone(encryptedPhone);

    for (const approval of pendingApprovals) {
      if (approval.status === 'pending') {
        await storage.updatePendingApprovalStatus(approval.id, 'invalidated');
        console.log(`❌ INVALIDATED: Pending approval ${approval.id} due to interleaved message from ${phoneNumber}`);
      }
    }
  }

  /**
   * Process "Z" or "z" approval command
   * Checks if there's a valid pending approval and processes it
   */
  async processZApproval(phoneNumber: string): Promise<{ success: boolean; message: string }> {
    const encryptedPhone = deterministicEncryptionService.encryptDeterministic(phoneNumber);

    // Find the most recent pending approval for this phone number
    const pendingApprovals = await storage.getPendingApprovalsByPhone(encryptedPhone);
    console.log(`🔍 Z APPROVAL: Found ${pendingApprovals.length} pending approvals for ${phoneNumber}`);

    for (const approval of pendingApprovals) {
      console.log(`📋 Approval ${approval.id}: status=${approval.status}, expires=${approval.expiresAt}, now=${new Date()}`);
    }

    const validPendingApproval = pendingApprovals.find((approval: PendingApproval) => 
      approval.status === 'pending' && new Date() <= approval.expiresAt
    );

    if (!validPendingApproval) {
      // Provide more specific error messages based on what we found
      if (pendingApprovals.length === 0) {
        console.log(`❌ Z APPROVAL: No pending approvals found for ${phoneNumber}`);
        await twilioService.sendSMS(phoneNumber, 'SayWell: No pending approval found. Please send a message first.');
        return { 
          success: false, 
          message: 'No pending approvals found for this phone number' 
        };
      } else {
        const invalidatedCount = pendingApprovals.filter(a => a.status === 'invalidated').length;
        const expiredCount = pendingApprovals.filter(a => new Date() > a.expiresAt).length;
        const processedCount = pendingApprovals.filter(a => a.status === 'approved' || a.status === 'rejected').length;

        console.log(`❌ Z APPROVAL: Found approvals but none valid - invalidated: ${invalidatedCount}, expired: ${expiredCount}, processed: ${processedCount}`);

        if (invalidatedCount > 0) {
          await twilioService.sendSMS(phoneNumber, 'SayWell: Suggested msg not sent due to interleaved messages');
          return { 
            success: false, 
            message: 'Pending approval was invalidated due to interleaved messages' 
          };
        } else if (expiredCount > 0) {
          await twilioService.sendSMS(phoneNumber, 'SayWell: Approval expired. Please send your message again.');
          return { 
            success: false, 
            message: 'Pending approval expired' 
          };
        } else {
          await twilioService.sendSMS(phoneNumber, 'SayWell: Approval already processed. Please send a new message.');
          return { 
            success: false, 
            message: 'Pending approval already processed' 
          };
        }
      }
    }

    // Process the approval
    return await this.processApproval(validPendingApproval.approvalToken, 'approve');
  }

  /**
   * Clean up expired approvals (run periodically)
   */
  async cleanupExpiredApprovals(): Promise<void> {
    await storage.expireOldPendingApprovals();
    console.log(`🧹 CLEANUP: Expired old pending approvals`);
  }
}

export const secureApprovalService = new SecureApprovalService();