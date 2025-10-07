
import { Pool } from 'pg';
import crypto from 'crypto';

console.log('🔍 Testing database + encryption...');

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
}

async function testDatabaseEncryption() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔍 Creating encryption service...');
    const encryptionService = new EncryptionService();
    
    console.log('🔍 Connecting to database...');
    const client = await pool.connect();
    
    console.log('🔍 Checking if encrypted_message_text column exists...');
    const columnResult = await client.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'imported_messages' 
      AND column_name = 'encrypted_message_text'
    `);
    
    if (columnResult.rows.length === 0) {
      console.log('🔍 Adding encrypted_message_text column...');
      await client.query(`
        ALTER TABLE imported_messages 
        ADD COLUMN encrypted_message_text text
      `);
      console.log('✅ Column added');
    } else {
      console.log('✅ Column already exists');
    }
    
    console.log('🔍 Getting first message...');
    const result = await client.query(`
      SELECT id, message_text 
      FROM imported_messages 
      WHERE message_text IS NOT NULL 
      LIMIT 1
    `);
    
    if (result.rows.length === 0) {
      console.log('❌ No messages found to test with');
      return;
    }
    
    const row = result.rows[0];
    console.log('✅ Found message. ID:', row.id, 'Text length:', row.message_text.length);
    
    console.log('🔍 Encrypting message...');
    const encrypted = encryptionService.encrypt(row.message_text);
    console.log('✅ Encryption successful. Length:', encrypted.length);
    
    console.log('🔍 Updating database...');
    await client.query(`
      UPDATE imported_messages 
      SET encrypted_message_text = $1 
      WHERE id = $2
    `, [encrypted, row.id]);
    console.log('✅ Database update successful');
    
    client.release();
    await pool.end();
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
  }
}

testDatabaseEncryption();
