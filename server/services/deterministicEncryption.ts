import crypto from 'crypto';

/**
 * Deterministic Encryption Service for Database Lookups
 * 
 * This service provides deterministic encryption for fields that need to be searchable
 * in the database (like phone numbers). It uses a consistent IV derived from the input
 * data, ensuring the same plaintext always produces the same ciphertext.
 * 
 * IMPORTANT: This is less secure than random IV encryption but necessary for database
 * lookups. Use this ONLY for indexed/searchable fields. Use regular encryption for
 * message content and other non-searchable sensitive data.
 */
class DeterministicEncryptionService {
  private key: Buffer;
  private salt: string = 'saywell-deterministic-v1';

  constructor() {
    const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
    this.key = Buffer.from(ENCRYPTION_KEY, 'hex');
    if (this.key.length !== 32) {
      throw new Error('Encryption key must be 32 bytes (64 hex characters)');
    }
  }

  /**
   * Create a deterministic IV from the input data
   * This ensures the same input always produces the same IV
   */
  private createDeterministicIV(text: string): Buffer {
    const hash = crypto.createHash('sha256')
      .update(text + this.salt)
      .digest();
    // Take first 16 bytes of hash for IV
    return hash.slice(0, 16);
  }

  /**
   * Check if a value is a special system identifier that should never be encrypted
   */
  private isSpecialSystemValue(text: string): boolean {
    return text === 'SYSTEM_WELCOME' || text === 'TALKBACK' || text === '~not saved~';
  }

  /**
   * Encrypt data deterministically (same input = same output)
   * Use this for phone numbers and other searchable fields
   */
  encryptDeterministic(text: string): string {
    // Don't encrypt special system values
    if (this.isSpecialSystemValue(text)) {
      return text;
    }
    
    try {
      const iv = this.createDeterministicIV(text);
      const cipher = crypto.createCipheriv('aes-256-cbc', this.key, iv);
      
      let encrypted = cipher.update(text, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      // Prefix with 'det:' to distinguish from random IV encryption
      return `det:${iv.toString('hex')}:${encrypted}`;
    } catch (error) {
      console.error('❌ Deterministic encryption failed:', error);
      throw new Error('Failed to encrypt data deterministically');
    }
  }

  /**
   * Decrypt deterministically encrypted data
   */
  decryptDeterministic(encryptedText: string): string {
    // Don't decrypt special system values (handles mixed data scenarios)
    if (this.isSpecialSystemValue(encryptedText)) {
      return encryptedText;
    }
    
    try {
      if (!encryptedText.startsWith('det:')) {
        throw new Error('Not a deterministic encrypted value');
      }

      const parts = encryptedText.substring(4).split(':'); // Remove 'det:' prefix
      if (parts.length !== 2) {
        throw new Error('Invalid deterministic encrypted data format');
      }

      const iv = Buffer.from(parts[0], 'hex');
      const encrypted = parts[1];

      const decipher = crypto.createDecipheriv('aes-256-cbc', this.key, iv);

      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      console.error('❌ Deterministic decryption failed:', error);
      throw new Error('Failed to decrypt deterministic data');
    }
  }

  /**
   * Check if a value is deterministically encrypted
   */
  isDeterministicEncrypted(value: string): boolean {
    return value.startsWith('det:');
  }

  /**
   * Migrate from random IV to deterministic encryption
   * Useful for existing encrypted phone numbers
   */
  migrateToDeteministic(encryptedText: string, decryptFn: (text: string) => string): string {
    try {
      // If already deterministic, return as-is
      if (this.isDeterministicEncrypted(encryptedText)) {
        return encryptedText;
      }

      // Decrypt with old method and re-encrypt deterministically
      const plaintext = decryptFn(encryptedText);
      return this.encryptDeterministic(plaintext);
    } catch (error) {
      console.error('Migration failed for value:', encryptedText);
      throw error;
    }
  }
}

export const deterministicEncryptionService = new DeterministicEncryptionService();
export const deterministicEncryption = deterministicEncryptionService; // Legacy export for backward compatibility