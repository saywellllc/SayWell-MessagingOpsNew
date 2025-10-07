import twilio from 'twilio';
import crypto from 'crypto';
import { messageRatioEmergencySwitch } from './messageRatioEmergencySwitch.js';

export class TwilioService {
  private client: twilio.Twilio;
  private accountSid: string;
  private authToken: string;
  private twilioPhone: string;

  constructor() {
    this.accountSid = process.env.TWILIO_ACCOUNT_SID!;
    this.authToken = process.env.TWILIO_AUTH_TOKEN!;
    this.twilioPhone = process.env.TWILIO_PHONE_NUMBER!;
    

    
    if (!this.accountSid || !this.authToken || !this.twilioPhone) {
      throw new Error('Missing Twilio configuration');
    }
    
    this.client = twilio(this.accountSid, this.authToken);
  }

  /**
   * TEST FUNCTION: Schedule delayed redaction of message body
   * This schedules redaction after webhook response to avoid blocking Twilio
   */
  scheduleDelayedRedaction(messageSid: string, testPhone: string): void {
    console.log(`🧪 SCHEDULING DELAYED REDACTION: SID ${messageSid} will be redacted in 5 seconds`);
    
    // Schedule redaction after webhook response
    setTimeout(async () => {
      const startTime = Date.now();
      try {
        console.log(`🧪 EXECUTING DELAYED REDACTION: Attempting to redact SID: ${messageSid}`);
        
        // Make the API call to redact the message body
        const result = await this.client.messages(messageSid).update({
          body: '' // Set body to empty string
        });
        
        const timing = Date.now() - startTime;
        console.log(`✅ DELAYED REDACTION SUCCESS: SID ${messageSid} redacted in ${timing}ms`);
        console.log(`   Status after redaction: ${result.status}`);
        console.log(`   Body after redaction: "${result.body}"`);
        
        // Send success notification
        await this.sendSMS(testPhone, `SayWell Test: Delayed redaction SUCCESS! Timing: ${timing}ms. Check Twilio console.`);
        
      } catch (error: any) {
        const timing = Date.now() - startTime;
        console.error(`❌ DELAYED REDACTION FAILED: SID ${messageSid} failed in ${timing}ms`);
        console.error(`   Error: ${error.message}`);
        console.error(`   Code: ${error.code}`);
        
        // Send failure notification
        await this.sendSMS(testPhone, `SayWell Test: Delayed redaction FAILED: ${error.message}`);
      }
    }, 5000); // Wait 5 seconds after webhook completes
  }

  /**
   * PRODUCTION: Schedule automatic redaction of message body for privacy
   * Silently redacts message content from Twilio's systems after processing
   */
  scheduleAutomaticRedaction(messageSid: string, messageBody: string): void {
    console.log(`🔒 REDACTION CHECK: Evaluating message for automatic redaction`);
    console.log(`   SID: ${messageSid}`);
    console.log(`   Message: "${messageBody}"`);
    
    // Check if message should be excluded from redaction
    if (this.shouldExcludeFromRedaction(messageBody)) {
      console.log(`🔒 REDACTION SKIPPED: Message excluded from automatic redaction`);
      return;
    }
    
    console.log(`🔒 SCHEDULING AUTOMATIC REDACTION: SID ${messageSid} will be redacted in 5 seconds`);
    
    // Schedule redaction after webhook response
    setTimeout(async () => {
      try {
        console.log(`🔒 EXECUTING AUTOMATIC REDACTION: SID ${messageSid}`);
        
        // Make the API call to redact the message body
        const result = await this.client.messages(messageSid).update({
          body: '' // Set body to empty string
        });
        
        console.log(`✅ AUTOMATIC REDACTION SUCCESS: SID ${messageSid} redacted from Twilio systems`);
        console.log(`   Status after redaction: ${result.status}`);
        console.log(`   Body after redaction: "${result.body}"`);
        
      } catch (error: any) {
        console.error(`❌ AUTOMATIC REDACTION FAILED: SID ${messageSid}`);
        console.error(`   Error: ${error.message}`);
        console.error(`   Code: ${error.code}`);
        // Don't send notifications for production redaction failures
      }
    }, 5000); // Wait 5 seconds after webhook completes
  }

  /**
   * Check if a message should be excluded from automatic redaction
   */
  private shouldExcludeFromRedaction(messageBody: string): boolean {
    const trimmedMessage = messageBody.trim().toLowerCase();
    
    // Exclude OTP-related messages (contain digits and OTP keywords)
    const otpKeywords = ['code', 'verification', 'verify', 'otp', 'pin'];
    const hasDigits = /\d/.test(messageBody);
    const hasOtpKeywords = otpKeywords.some(keyword => trimmedMessage.includes(keyword));
    if (hasDigits && hasOtpKeywords) {
      console.log(`🔒 REDACTION EXCLUSION: OTP message detected`);
      return true;
    }
    
    // Exclude STOP and HELP commands (case insensitive)
    if (trimmedMessage === 'stop' || trimmedMessage === 'help') {
      console.log(`🔒 REDACTION EXCLUSION: ${trimmedMessage.toUpperCase()} command detected`);
      return true;
    }
    
    return false;
  }

  /**
   * Get the appropriate base URL based on environment
   */
  private getBaseUrl(): string {
    const nodeEnv = process.env.NODE_ENV?.toLowerCase();
    
    if (nodeEnv === 'development') {
      // In development, use Replit dev URL
      const replSlug = process.env.REPL_SLUG;
      const replOwner = process.env.REPL_OWNER;
      
      if (replSlug && replOwner) {
        return `https://${replSlug}.${replOwner}.repl.co`;
      }
    }
    
    // In production or if Replit vars not available, use ENVIRONMENT_URL
    return process.env.ENVIRONMENT_URL;
  }

  /**
   * Check if this is a test message that should not be sent
   */
  private isTestMessage(message: string, context?: string): boolean {
    const testIndicators = [
      'TEST:',
      'VALIDATION:',
      'HEALTH_CHECK:',
      'DEVELOPMENT_TEST:',
      'SYSTEM_CHECK:',
      'COMPONENT_TEST:'
    ];
    
    return testIndicators.some(indicator => 
      message.startsWith(indicator) || 
      (context && context.includes('test'))
    );
  }

  /**
   * Send SMS message through Twilio
   */
  async sendSMS(to: string, message: string, from?: string, context?: string): Promise<{ success: boolean; sid?: string; error?: string; isTest?: boolean }> {
    try {
      const fromNumber = from || this.twilioPhone;

      // TEST MESSAGE CHECK: Block test messages from being sent or logged
      if (this.isTestMessage(message, context)) {
        console.log(`🧪 TEST MESSAGE: Not sending "${message}" to ${to} (marked as test)`);
        return { 
          success: true, 
          sid: `SM_TEST_BLOCKED_${Date.now()}`,
          isTest: true 
        };
      }

      // EMERGENCY STOP: Check message ratio emergency switch FIRST
      if (messageRatioEmergencySwitch.shouldBlockOutbound()) {
        const status = messageRatioEmergencySwitch.getStatus();
        console.error(`🚨 SMS BLOCKED by MessageRatioEmergencySwitch - Ratio: ${status.currentRatio.toFixed(1)}:1`);
        return { 
          success: false, 
          error: `Emergency stop active - message ratio ${status.currentRatio.toFixed(1)}:1 exceeds threshold`
        };
      }

      // Record outbound message attempt for ratio tracking (only for non-test messages)
      messageRatioEmergencySwitch.recordOutboundMessage();
      

      
      const result = await this.client.messages.create({
        body: message,
        from: fromNumber,
        to: to,
        statusCallback: `${this.getBaseUrl()}/api/sms/status`
      });

      console.log(`📱 SMS sent from ${fromNumber} to ${to} | SID: ${result.sid}`);
      return { success: true, sid: result.sid };
    } catch (error: any) {
      console.error(`❌ Failed to send SMS from ${from || this.twilioPhone} to ${to}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send MMS message with media attachments through Twilio
   */
  async sendMMS(to: string, message: string, mediaUrls: string[], from?: string, context?: string): Promise<{ success: boolean; sid?: string; error?: string; isTest?: boolean }> {
    try {
      const fromNumber = from || this.twilioPhone;

      // TEST MESSAGE CHECK: Block test messages from being sent or logged
      if (this.isTestMessage(message, context)) {
        console.log(`🧪 TEST MMS: Not sending "${message}" with ${mediaUrls.length} media files to ${to} (marked as test)`);
        return { 
          success: true, 
          sid: `MM_TEST_BLOCKED_${Date.now()}`,
          isTest: true 
        };
      }
      
      const result = await this.client.messages.create({
        body: message,
        from: fromNumber,
        to: to,
        mediaUrl: mediaUrls,
        statusCallback: `${this.getBaseUrl()}/api/sms/status`
      });

      console.log(`📱 MMS sent from ${fromNumber} to ${to} with ${mediaUrls.length} media files | SID: ${result.sid}`);
      return { success: true, sid: result.sid };
    } catch (error: any) {
      console.error(`❌ Failed to send MMS from ${from || this.twilioPhone} to ${to}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Validate Twilio webhook signature for security
   */
  validateWebhookSignature(
    twilioSignature: string,
    url: string,
    params: Record<string, any>
  ): boolean {
    try {
      // Create the expected signature
      const data = Object.keys(params)
        .sort()
        .map(key => `${key}${params[key]}`)
        .join('');
      
      const expectedSignature = crypto
        .createHmac('sha1', this.authToken)
        .update(url + data)
        .digest('base64');

      // Ensure both buffers are the same length for timing-safe comparison
      const providedSigBuffer = Buffer.from(twilioSignature, 'base64');
      const expectedSigBuffer = Buffer.from(expectedSignature, 'base64');
      
      if (providedSigBuffer.length !== expectedSigBuffer.length) {
        console.log('⚠️ Signature length mismatch - invalid signature format');
        return false;
      }

      return crypto.timingSafeEqual(providedSigBuffer, expectedSigBuffer);
    } catch (error) {
      console.error('❌ Webhook signature validation failed:', error);
      return false;
    }
  }

  /**
   * Parse incoming Twilio webhook data including MMS media
   */
  parseWebhookData(body: any): {
    from: string;
    to: string;
    message: string;
    messageSid: string;
    numMedia: number;
    mediaUrls: string[];
    mediaTypes: string[];
  } {
    const numMedia = parseInt(body.NumMedia || '0', 10);
    const mediaUrls: string[] = [];
    const mediaTypes: string[] = [];
    
    // Extract media URLs and types for MMS
    for (let i = 0; i < numMedia; i++) {
      const mediaUrl = body[`MediaUrl${i}`];
      const mediaType = body[`MediaContentType${i}`];
      if (mediaUrl) {
        mediaUrls.push(mediaUrl);
        mediaTypes.push(mediaType || 'unknown');
      }
    }
    
    return {
      from: body.From || '',
      to: body.To || '',
      message: body.Body || '',
      messageSid: body.MessageSid || '',
      numMedia,
      mediaUrls,
      mediaTypes
    };
  }

  /**
   * Parse Twilio status callback webhook data
   */
  parseStatusCallbackData(body: any): {
    messageSid: string;
    messageStatus: string;
    errorCode?: string;
    errorMessage?: string;
    to: string;
    from: string;
  } {
    return {
      messageSid: body.MessageSid || '',
      messageStatus: body.MessageStatus || '',
      errorCode: body.ErrorCode || undefined,
      errorMessage: body.ErrorMessage || undefined,
      to: body.To || '',
      from: body.From || ''
    };
  }

  /**
   * Download media from Twilio URL using authentication
   */
  async downloadMedia(mediaUrl: string): Promise<{ success: boolean; data?: Buffer; contentType?: string; error?: string }> {
    try {
      // Fetch the media directly from Twilio URL with authentication
      const mediaResponse = await fetch(mediaUrl, {
        headers: {
          'Authorization': `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64')}`
        }
      });
      
      if (!mediaResponse.ok) {
        throw new Error(`Failed to download media: ${mediaResponse.statusText}`);
      }
      
      const data = Buffer.from(await mediaResponse.arrayBuffer());
      const contentType = mediaResponse.headers.get('content-type') || 'application/octet-stream';
      
      return { success: true, data, contentType };
    } catch (error: any) {
      console.error('Failed to download media from Twilio:', error);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Convert Twilio media URLs to our proxy URLs
   */
  convertToProxyUrls(mediaUrls: string[]): string[] {
    const baseUrl = this.getBaseUrl();
    
    return mediaUrls.map(mediaUrl => {
      // Encode the full Twilio URL so we can pass it as a URL parameter
      const encodedUrl = encodeURIComponent(mediaUrl);
      return `${baseUrl}/api/media/${encodedUrl}`;
    });
  }

  /**
   * Check Twilio service status
   */
  async checkServiceStatus(): Promise<{ success: boolean; error?: string }> {
    try {
      // Test by fetching account info
      await this.client.api.accounts(this.accountSid).fetch();
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }
}

export const twilioService = new TwilioService();