import { storage } from '../storage';
import { twilioService } from './twilio';
import { phoneFormatToStore } from '@shared/phoneUtils';

export interface OTPConfig {
  expirationMinutes?: number;
  messageTemplate?: (code: string) => string;
  requireActiveRelationship?: boolean;
}

export interface OTPResult {
  success: boolean;
  error?: string;
  phoneNumber?: string;
}

export class OTPService {
  // Development bypass configuration
  private readonly DEV_BYPASS_PHONE = '+14708278275';
  // Demo bypass configuration
  private readonly DEMO_BYPASS_PHONE = '+19999999999';
  private readonly DEMO_BYPASS_CODE = '999999';

  /**
   * Check if OTP development mode is enabled
   */
  private isOTPDevMode(): boolean {
    return process.env.OTP_DEV_MODE === '1';
  }

  /**
   * Check if phone number should bypass OTP in development mode
   */
  private shouldBypassOTP(phoneNumber: string): boolean {
    if (!this.isOTPDevMode()) return false;
    const normalized = phoneFormatToStore(phoneNumber);
    return normalized === this.DEV_BYPASS_PHONE;
  }

  /**
   * Check if phone number should bypass OTP for demo purposes
   */
  private shouldBypassDemo(phoneNumber: string): boolean {
    const normalized = phoneFormatToStore(phoneNumber);
    return normalized === this.DEMO_BYPASS_PHONE;
  }

  /**
   * Generate 6-digit OTP code
   */
  private generateOTPCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Check if this is a test OTP that should not be sent
   */
  private isTestOTP(phoneNumber: string, context?: string): boolean {
    return (context && context.includes('test')) ||
           phoneNumber.includes('test') ||
           phoneNumber.includes('fake');
  }

  /**
   * Send OTP code via SMS
   */
  async sendOTP(
    phoneNumber: string, 
    config: OTPConfig = {},
    context?: string
  ): Promise<OTPResult> {
    try {
      const normalizedPhone = phoneFormatToStore(phoneNumber);
      const {
        expirationMinutes = 3,
        messageTemplate = (code: string) => `Your SayWell verification code is: ${code}. This code expires in ${expirationMinutes} minutes.`,
        requireActiveRelationship = false
      } = config;

      // DEV BYPASS: Skip OTP for dev phone in dev mode
      if (this.shouldBypassOTP(normalizedPhone)) {
        console.log(`🔧 DEV MODE: Bypassing OTP for ${normalizedPhone} (OTP_DEV_MODE enabled)`);
        // Store a dummy code for verification using the correct method
        const expiresAt = new Date(Date.now() + expirationMinutes * 60 * 1000);
        await storage.createUserOtp({
          phoneNumber: normalizedPhone,
          otpCode: '000000',
          expiresAt
        });
        return { 
          success: true, 
          phoneNumber: normalizedPhone 
        };
      }

      // DEMO BYPASS: Skip OTP for demo phone number
      if (this.shouldBypassDemo(normalizedPhone)) {
        console.log(`🎭 DEMO MODE: Bypassing OTP for demo phone ${normalizedPhone}`);
        // Store the demo code for verification
        const expiresAt = new Date(Date.now() + expirationMinutes * 60 * 1000);
        await storage.createUserOtp({
          phoneNumber: normalizedPhone,
          otpCode: this.DEMO_BYPASS_CODE,
          expiresAt
        });
        return { 
          success: true, 
          phoneNumber: normalizedPhone 
        };
      }

      // TEST CHECK: Block test OTPs from being sent or logged
      if (this.isTestOTP(normalizedPhone, context)) {
        console.log(`🧪 TEST OTP: Not sending verification code to ${normalizedPhone} (marked as test)`);
        return { 
          success: true, 
          phoneNumber: normalizedPhone 
        };
      }

      // Check if active relationship is required
      if (requireActiveRelationship) {
        const hasActiveRelationship = await storage.hasActiveRelationship(normalizedPhone);
        if (!hasActiveRelationship) {
          console.log(`❌ No active relationship found for ${normalizedPhone}`);
          return { success: false, error: 'Unable to send code' };
        }
      }

      // Generate OTP
      const otpCode = this.generateOTPCode();
      const expiresAt = new Date(Date.now() + expirationMinutes * 60 * 1000);

      // Store OTP in database
      await storage.createUserOtp({
        phoneNumber: normalizedPhone,
        otpCode,
        expiresAt
      });

      // Send SMS using the centralized Twilio number from secrets
      const message = messageTemplate(otpCode);
      const smsResult = await twilioService.sendSMS(normalizedPhone, message);

      if (!smsResult.success) {
        console.error(`❌ Failed to send OTP to ${normalizedPhone}: ${smsResult.error}`);
        return { success: false, error: 'Failed to send verification code' };
      }

      console.log(`📲 OTP sent to ${normalizedPhone} | SID: ${smsResult.sid}`);
      return { 
        success: true, 
        phoneNumber: normalizedPhone 
      };

    } catch (error) {
      console.error('❌ Error sending OTP:', error);
      return { success: false, error: 'Failed to send verification code' };
    }
  }

  /**
   * Verify OTP code
   */
  async verifyOTP(phoneNumber: string, otpCode: string): Promise<OTPResult> {
    try {
      const normalizedPhone = phoneFormatToStore(phoneNumber);
      
      console.log(`🔐 OTP verification attempt for ${normalizedPhone}`);

      // DEV BYPASS: Accept any code for dev phone in dev mode
      if (this.shouldBypassOTP(normalizedPhone)) {
        console.log(`🔧 DEV MODE: Bypassing OTP verification for ${normalizedPhone} (OTP_DEV_MODE enabled)`);
        // Clean up any stored OTP
        await storage.verifyUserOtp(normalizedPhone, '000000');
        return { 
          success: true, 
          phoneNumber: normalizedPhone 
        };
      }

      // DEMO BYPASS: Accept only the demo code for demo phone
      if (this.shouldBypassDemo(normalizedPhone)) {
        console.log(`🎭 DEMO MODE: Verifying demo code for ${normalizedPhone}`);
        if (otpCode === this.DEMO_BYPASS_CODE) {
          // Clean up the stored demo OTP
          await storage.verifyUserOtp(normalizedPhone, this.DEMO_BYPASS_CODE);
          console.log(`✅ Demo OTP verified successfully for ${normalizedPhone}`);
          return { 
            success: true, 
            phoneNumber: normalizedPhone 
          };
        } else {
          console.log(`❌ Invalid demo OTP for ${normalizedPhone}: expected ${this.DEMO_BYPASS_CODE}, got ${otpCode}`);
          return { success: false, error: 'Invalid or expired code' };
        }
      }

      const isValidOtp = await storage.verifyUserOtp(normalizedPhone, otpCode);
      
      if (!isValidOtp) {
        console.log(`❌ Invalid OTP for ${normalizedPhone}`);
        return { success: false, error: 'Invalid or expired code' };
      }

      console.log(`✅ OTP verified successfully for ${normalizedPhone}`);
      return { 
        success: true, 
        phoneNumber: normalizedPhone 
      };

    } catch (error) {
      console.error('❌ Error verifying OTP:', error);
      return { success: false, error: 'Failed to verify code' };
    }
  }
}

export const otpService = new OTPService();