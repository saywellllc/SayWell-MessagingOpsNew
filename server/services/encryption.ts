import crypto from 'crypto';

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
const ALGORITHM = 'aes-256-gcm';

export class EncryptionService {
  private key: Buffer;

  constructor() {
    this.key = Buffer.from(ENCRYPTION_KEY, 'hex');
    if (this.key.length !== 32) {
      throw new Error('Encryption key must be 32 bytes (64 hex characters)');
    }
  }

  /**
   * Encrypt sensitive data (phone numbers, messages) - Fixed implementation
   */
  encrypt(text: string): string {
    // Don't encrypt special placeholder values
    if (text === '~not saved~') {
      return text;
    }
    
    try {
      const iv = crypto.randomBytes(16); // Use 16 bytes for AES-256-CBC
      const cipher = crypto.createCipheriv('aes-256-cbc', this.key, iv);
      
      let encrypted = cipher.update(text, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      // Combine iv and encrypted data with 'enc:' prefix
      return `enc:${iv.toString('hex')}:${encrypted}`;
    } catch (error) {
      console.error('❌ Encryption failed:', error);
      throw new Error('Failed to encrypt data');
    }
  }

  /**
   * Decrypt sensitive data - Fixed implementation
   */
  decrypt(encryptedText: string): string {
    // Don't decrypt special placeholder values
    if (encryptedText === '~not saved~') {
      return encryptedText;
    }
    
    try {
      // Handle both prefixed (new) and non-prefixed (legacy) formats
      const textToDecrypt = encryptedText.startsWith('enc:') 
        ? encryptedText.substring(4)  // Remove 'enc:' prefix
        : encryptedText;              // Handle legacy format

      const parts = textToDecrypt.split(':');
      if (parts.length !== 2) {
        throw new Error('Invalid encrypted data format');
      }

      const iv = Buffer.from(parts[0], 'hex');
      const encrypted = parts[1];

      const decipher = crypto.createDecipheriv('aes-256-cbc', this.key, iv);

      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      console.error('❌ Decryption failed:', error);
      throw new Error('Failed to decrypt data');
    }
  }

  /**
   * Create hash for anonymization (one-way)
   */
  createHash(data: string, salt?: string): string {
    const actualSalt = salt || 'saywell-hash-salt';
    return crypto
      .createHash('sha256')
      .update(data + actualSalt)
      .digest('hex');
  }

  /**
   * Generate secure random token
   */
  generateToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Secure comparison of strings (timing-safe)
   */
  safeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  }
}

export const encryptionService = new EncryptionService();