import { TwilioService } from './twilio';

/**
 * Deployment Safety Service
 * 
 * Monitors for dangerous production configurations and sends alerts
 * to +14708278275 if detected:
 * - Dev mode enabled in production environment
 * - Test phone number (614) configured as TWILIO_PHONE_NUMBER
 */
export class DeploymentSafetyService {
  private static instance: DeploymentSafetyService;
  private twilioService: TwilioService;
  private alertPhone = '+14708278275';
  private dangerousNumbers = ['614']; // Numbers that should never be in production
  
  private constructor() {
    this.twilioService = new TwilioService();
  }

  public static getInstance(): DeploymentSafetyService {
    if (!DeploymentSafetyService.instance) {
      DeploymentSafetyService.instance = new DeploymentSafetyService();
    }
    return DeploymentSafetyService.instance;
  }

  /**
   * Performs comprehensive deployment safety checks
   * Should be called during server startup
   */
  public async performStartupSafetyCheck(): Promise<void> {
    console.log('🛡️ Performing deployment safety checks...');
    
    try {
      const issues = await this.detectSafetyIssues();
      
      if (issues.length > 0) {
        console.error('⚠️ DEPLOYMENT SAFETY ISSUES DETECTED:');
        issues.forEach((issue, index) => {
          console.error(`   ${index + 1}. ${issue}`);
        });
        
        await this.sendSafetyAlert(issues);
      } else {
        console.log('✅ Deployment safety checks passed');
      }
    } catch (error) {
      console.error('❌ Deployment safety check failed:', error);
    }
  }

  /**
   * Detects potential deployment safety issues
   * Only checks for issues that would be dangerous in production
   */
  private async detectSafetyIssues(): Promise<string[]> {
    const issues: string[] = [];
    
    // Only check for deployment issues if we're in a production-like environment
    const isProductionLike = this.isProductionLikeEnvironment();
    
    if (!isProductionLike) {
      // In development, no safety alerts needed
      return issues;
    }
    
    // Check for dev mode in production
    if (this.isDevModeInProduction()) {
      issues.push('DEV MODE ENABLED IN PRODUCTION - OTP bypassing active');
    }
    
    // Check for dangerous phone numbers (only in production)
    const dangerousPhoneIssue = this.checkDangerousPhoneNumbers();
    if (dangerousPhoneIssue) {
      issues.push(dangerousPhoneIssue);
    }
    
    return issues;
  }

  /**
   * Determines if we're in a production-like environment
   */
  private isProductionLikeEnvironment(): boolean {
    const nodeEnv = process.env.NODE_ENV?.toLowerCase();
    const replitEnvironment = process.env.REPLIT_DEPLOYMENT;
    
    // Consider it "production-like" if:
    // - NODE_ENV is production, OR
    // - Running in a Replit deployment
    return nodeEnv === 'production' || !!replitEnvironment;
  }

  /**
   * Checks if dev mode is enabled in a production-like environment
   */
  private isDevModeInProduction(): boolean {
    const otpDevMode = process.env.OTP_DEV_MODE === '1';
    return this.isProductionLikeEnvironment() && otpDevMode;
  }

  /**
   * Checks for dangerous phone numbers in TWILIO_PHONE_NUMBER
   */
  private checkDangerousPhoneNumbers(): string | null {
    const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;
    
    if (!twilioPhoneNumber) {
      return 'TWILIO_PHONE_NUMBER is not configured';
    }
    
    // Check if it contains any dangerous number patterns
    for (const dangerousNumber of this.dangerousNumbers) {
      if (twilioPhoneNumber.includes(dangerousNumber)) {
        return `DANGEROUS PHONE NUMBER DETECTED: ${twilioPhoneNumber} contains ${dangerousNumber} (dev-only number)`;
      }
    }
    
    return null;
  }

  /**
   * Sends safety alert SMS to the alert phone number
   */
  private async sendSafetyAlert(issues: string[]): Promise<void> {
    try {
      const environment = process.env.NODE_ENV || 'unknown';
      const replitUrl = process.env.REPLIT_DOMAIN 
        ? `https://${process.env.REPLIT_DOMAIN}` 
        : 'Unknown deployment';
      
      const alertMessage = [
        'SAYWELL DEPLOYMENT SAFETY ALERT',
        '',
        `Environment: ${environment}`,
        `URL: ${replitUrl}`,
        '',
        'Issues detected:',
        ...issues.map((issue, index) => `${index + 1}. ${issue}`),
        '',
        'Action required: Fix configuration before production use!',
        '',
        `Time: ${new Date().toISOString()}`
      ].join('\n');

      console.log('📱 Sending deployment safety alert to', this.alertPhone);
      
      await this.twilioService.sendSMS(
        this.alertPhone,
        alertMessage,
        undefined, // Use default from number
        'DEPLOYMENT_SAFETY_ALERT' // Context for tracking
      );
      
      console.log('✅ Deployment safety alert sent successfully');
      
    } catch (error) {
      console.error('❌ Failed to send deployment safety alert:', error);
    }
  }

  /**
   * Performs runtime safety check (can be called periodically)
   * Less comprehensive than startup check
   */
  public async performRuntimeSafetyCheck(): Promise<boolean> {
    const issues = await this.detectSafetyIssues();
    return issues.length === 0;
  }
}