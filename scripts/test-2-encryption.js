
import crypto from 'crypto';

console.log('🔍 Testing encryption service...');
console.log('ENCRYPTION_KEY exists:', !!process.env.ENCRYPTION_KEY);

class EncryptionService {
  constructor() {
    const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
    if (!ENCRYPTION_KEY) {
      throw new Error('ENCRYPTION_KEY environment variable is required');
    }
    
    this.key = Buffer.from(ENCRYPTION_KEY, 'hex');
    if (this.key.length !== 32) {
      throw new Error('Encryption key must be 32 bytes (64 hex characters)');
    }
  }

  encrypt(text) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', this.key, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    return `enc:${iv.toString('hex')}:${encrypted}`;
  }

  decrypt(encryptedText) {
    const textToDecrypt = encryptedText.startsWith('enc:') 
      ? encryptedText.substring(4)
      : encryptedText;

    const parts = textToDecrypt.split(':');
    const iv = Buffer.from(parts[0], 'hex');
    const encrypted = parts[1];

    const decipher = crypto.createDecipheriv('aes-256-cbc', this.key, iv);

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }
}

async function testEncryption() {
  try {
    console.log('🔍 Creating encryption service...');
    const encryptionService = new EncryptionService();
    console.log('✅ Encryption service created');

    const testText = "Hello, World!";
    console.log('🔍 Testing with text:', testText);
    
    const encrypted = encryptionService.encrypt(testText);
    console.log('✅ Encryption successful. Length:', encrypted.length);
    console.log('Encrypted starts with enc:?', encrypted.startsWith('enc:'));
    
    const decrypted = encryptionService.decrypt(encrypted);
    console.log('✅ Decryption successful:', decrypted);
    console.log('Round-trip successful?', decrypted === testText);
    
  } catch (error) {
    console.error('❌ Encryption error:', error.message);
    console.error('Full error:', error);
  }
}

testEncryption();
