import { twilioService } from './twilio';
import { storage } from '../storage';

/**
 * WelcomeMessageService - Sends welcome messages when new relationships are created
 */
export class WelcomeMessageService {

  /**
   * Send welcome messages to both parents when a new relationship is created
   */
  async sendWelcomeMessages(parentAPhone: string, parentBPhone: string, relationshipId: number, proxyNumber: string, isTalkBackMode: boolean = false): Promise<void> {
    console.log(`📩 WELCOME MESSAGES: Sending to Parent A (${parentAPhone}) and Parent B (${parentBPhone})`);

    // Prepare welcome messages - parentBPhone will be replaced with actual co-parent number in sendWelcomeSequence
    const welcomeMessages = [
      `Welcome to SayWell! Your phone number is now enrolled. You'll receive a variable number of SMS messages based on co-parent interaction. Texts to this number will connect to [coparent phone number].`,

      `If you wish to opt-out at any time, or received this in error, reply STOP. Note: this method of opt-out is not a termination of the signed terms and conditions`,

      `Start your first SayWell conversation with your coparent by texting here! Personalization settings and message history available at https://login.justsaywell.com. For questions or to terminate service, email support@justsaywell.com`
    ];

    // Add TalkBack mode message for Parent A if in TalkBack mode
    if (isTalkBackMode) {
      welcomeMessages.push(
        `Your number has been configured for test mode - any texts to this number will simulate co-parent responses to your text so you can get a feel for how SayWell works. You can start texting here now!`
      );
    }

    try {
      // Send welcome messages to Parent A (always, regardless of TalkBack mode)
      if (parentAPhone) {
        console.log(`📨 SENDING WELCOME SEQUENCE: To Parent A (${parentAPhone}), co-parent: ${parentBPhone}`);
        await this.sendWelcomeSequence(parentAPhone, parentBPhone, welcomeMessages, relationshipId, proxyNumber);
        console.log(`✅ PARENT A WELCOME SEQUENCE: Completed for ${parentAPhone}`);
      } else {
        console.log(`⚠️ SKIPPING PARENT A: No phone number provided`);
      }

      // Send welcome messages to Parent B (if not AI/TalkBack mode)
      if (parentBPhone && parentBPhone !== 'TALKBACK') {
        console.log(`📨 SENDING WELCOME SEQUENCE: To Parent B (${parentBPhone}), co-parent: ${parentAPhone}`);
        await this.sendWelcomeSequence(parentBPhone, parentAPhone, welcomeMessages, relationshipId, proxyNumber);
        console.log(`✅ PARENT B WELCOME SEQUENCE: Completed for ${parentBPhone}`);
      } else {
        console.log(`⚠️ SKIPPING PARENT B: Phone is ${parentBPhone} (TalkBack/AI mode)`);
      }

      console.log(`✅ WELCOME MESSAGES: Successfully sent to both parents`);

    } catch (error) {
      console.error('❌ WELCOME MESSAGES: Failed to send welcome messages:', error);
      throw error;
    }
  }

  /**
   * Send the sequence of welcome messages to a single parent
   */
  private async sendWelcomeSequence(
    recipientPhone: string,
    coParentPhone: string,
    messages: string[],
    relationshipId: number,
    proxyNumber: string
  ): Promise<void> {

    for (let i = 0; i < messages.length; i++) {
      const message = messages[i].replace(
        '[coparent phone number]',
        this.formatPhoneForDisplay(coParentPhone)
      );

      try {
        const twilioResponse = await twilioService.sendSMS(recipientPhone, message, proxyNumber, 'welcome');
        console.log(`📱 WELCOME MESSAGE ${i + 1}/${messages.length}: Sent to ${recipientPhone}`);

        // Only log to database if it's not a test message
        if (!twilioResponse.isTest) {
          try {
            await storage.createMessage({
              relationshipId: relationshipId,
              fromPhone: 'SYSTEM_WELCOME',
              toPhone: recipientPhone,
              originalMessage: message,
              finalMessage: message,
              moderationAction: 'pass',
              twilioMessageId: twilioResponse.sid || `WELCOME_${Date.now()}_${i + 1}`
            });
            console.log(`💾 WELCOME MESSAGE ${i + 1}/${messages.length}: Logged in database for ${recipientPhone}`);
          } catch (dbError: any) {
            console.error(`⚠️ WELCOME MESSAGE ${i + 1}/${messages.length}: Failed to log to database (continuing anyway):`, dbError.message);
            // Continue even if database logging fails
          }
        } else {
          console.log(`🧪 WELCOME MESSAGE ${i + 1}/${messages.length}: Test message not logged to database`);
        }

        // Small delay between messages to ensure proper delivery order
        if (i < messages.length - 1) {
          await this.delay(1000); // 1 second delay between messages
        }

      } catch (error) {
        console.error(`❌ WELCOME MESSAGE ${i + 1}/${messages.length}: Failed to send to ${recipientPhone}:`, error);
        throw error;
      }
    }
  }

  /**
   * Format phone number for display in welcome messages
   */
  private formatPhoneForDisplay(phone: string): string {
    if (phone === 'TALKBACK') {
      return 'TalkBack';
    }

    // Format phone number (e.g., +14708278275 -> +1 (470) 827-8275)
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length === 11 && cleaned.startsWith('1')) {
      const countryCode = cleaned.substring(0, 1);
      const areaCode = cleaned.substring(1, 4);
      const firstThree = cleaned.substring(4, 7);
      const lastFour = cleaned.substring(7);
      return `+${countryCode} (${areaCode}) ${firstThree}-${lastFour}`;
    }

    return phone; // Return original if formatting fails
  }

  /**
   * Simple delay utility
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export const welcomeMessageService = new WelcomeMessageService();