
/**
 * Encrypt Imported Messages Script
 * 
 * This script reads message_text from imported_messages table,
 * encrypts it using non-deterministic encryption, and stores
 * it in a new encrypted_message_text field with "enc:" prefix.
 */

import { Pool } from 'pg';
import crypto from 'crypto';

console.log('🔍 DEBUG: Script starting...');
console.log('🔍 DEBUG: Current working directory:', process.cwd());
console.log('🔍 DEBUG: Node.js version:', process.version);
console.log('🔍 DEBUG: Environment variables check:');
console.log('  - DATABASE_URL exists:', !!process.env.DATABASE_URL);
console.log('  - ENCRYPTION_KEY exists:', !!process.env.ENCRYPTION_KEY);

// Simple encryption class (mirroring the TypeScript version)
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
    if (text === '~not saved~') {
      return text;
    }
    
    try {
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv('aes-256-cbc', this.key, iv);
      
      let encrypted = cipher.update(text, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      return `enc:${iv.toString('hex')}:${encrypted}`;
    } catch (error) {
      console.error('❌ Encryption failed:', error);
      throw new Error('Failed to encrypt data');
    }
  }

  decrypt(encryptedText) {
    if (encryptedText === '~not saved~') {
      return encryptedText;
    }
    
    try {
      const textToDecrypt = encryptedText.startsWith('enc:') 
        ? encryptedText.substring(4)
        : encryptedText;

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
}

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

console.log('🔍 DEBUG: Database pool created');

// Initialize encryption service
let encryptionService;
try {
  console.log('🔍 DEBUG: Initializing encryption service...');
  encryptionService = new EncryptionService();
  console.log('🔍 DEBUG: Encryption service initialized successfully');
} catch (error) {
  console.error('🔍 DEBUG: Failed to initialize encryption service:', error);
  process.exit(1);
}

/**
 * Add encrypted_message_text column if it doesn't exist
 */
async function addEncryptedMessageColumn(client) {
  try {
    console.log('🔍 DEBUG: Adding encrypted_message_text column...');
    await client.query(`
      ALTER TABLE imported_messages 
      ADD COLUMN IF NOT EXISTS encrypted_message_text text
    `);
    console.log('✅ Added encrypted_message_text column');
  } catch (error) {
    console.error('🔍 DEBUG: Error adding column:', error.message);
    console.error('🔍 DEBUG: Full error object:', error);
    throw error;
  }
}

/**
 * Encrypt all message_text values and store in encrypted_message_text
 */
async function encryptImportedMessages() {
  console.log('🔍 DEBUG: Getting database client...');
  const client = await pool.connect();
  console.log('🔍 DEBUG: Database client connected');
  
  try {
    console.log('🔐 Starting encryption of imported messages...');
    
    // Add the encrypted column if it doesn't exist
    await addEncryptedMessageColumn(client);
    
    console.log('🔍 DEBUG: Starting transaction...');
    await client.query('BEGIN');
    
    // Get all messages that need encryption
    console.log('🔍 DEBUG: Querying for messages to encrypt...');
    const result = await client.query(`
      SELECT id, message_text 
      FROM imported_messages 
      WHERE encrypted_message_text IS NULL 
      AND message_text IS NOT NULL
      ORDER BY id
    `);
    
    console.log(`📊 Found ${result.rows.length} messages to encrypt`);
    console.log('🔍 DEBUG: Sample of first few messages:');
    result.rows.slice(0, 3).forEach((row, index) => {
      console.log(`  ${index + 1}. ID: ${row.id}, Text length: ${row.message_text?.length || 0}`);
    });
    
    let encryptedCount = 0;
    let errorCount = 0;
    
    for (const row of result.rows) {
      try {
        console.log(`🔍 DEBUG: Processing message ID ${row.id}...`);
        
        // Test encryption
        const encryptedText = encryptionService.encrypt(row.message_text);
        console.log(`🔍 DEBUG: Encryption successful for ID ${row.id}, encrypted length: ${encryptedText.length}`);
        
        // Update the record with encrypted text
        await client.query(`
          UPDATE imported_messages 
          SET encrypted_message_text = $1 
          WHERE id = $2
        `, [encryptedText, row.id]);
        
        encryptedCount++;
        
        if (encryptedCount <= 5 || encryptedCount % 50 === 0) {
          console.log(`🔄 Processed ${encryptedCount} messages...`);
        }
        
      } catch (error) {
        console.error(`❌ Error encrypting message ID ${row.id}:`, error.message);
        console.error('🔍 DEBUG: Full error for ID', row.id, ':', error);
        errorCount++;
        
        // Continue processing other messages even if one fails
        continue;
      }
    }
    
    console.log('🔍 DEBUG: Committing transaction...');
    await client.query('COMMIT');
    
    console.log('✅ Encryption completed successfully!');
    console.log(`📈 Encryption Summary:`);
    console.log(`   Total messages processed: ${result.rows.length}`);
    console.log(`   Successfully encrypted: ${encryptedCount}`);
    console.log(`   Errors: ${errorCount}`);
    
    return {
      success: true,
      totalProcessed: result.rows.length,
      encryptedCount: encryptedCount,
      errorCount: errorCount
    };
    
  } catch (error) {
    console.log('🔍 DEBUG: Rolling back transaction due to error...');
    await client.query('ROLLBACK');
    console.error('💥 Encryption process failed:', error.message);
    console.error('🔍 DEBUG: Full encryption error:', error);
    throw error;
  } finally {
    console.log('🔍 DEBUG: Releasing database client...');
    client.release();
  }
}

/**
 * Verify encryption results
 */
async function verifyEncryption() {
  console.log('🔍 DEBUG: Starting verification...');
  const client = await pool.connect();
  
  try {
    console.log('\n🔍 Verifying encryption results...');
    
    // Check total counts
    console.log('🔍 DEBUG: Querying total count...');
    const totalResult = await client.query('SELECT COUNT(*) as total FROM imported_messages');
    console.log('🔍 DEBUG: Querying encrypted count...');
    const encryptedResult = await client.query(`
      SELECT COUNT(*) as encrypted 
      FROM imported_messages 
      WHERE encrypted_message_text IS NOT NULL 
      AND encrypted_message_text LIKE 'enc:%'
    `);
    
    console.log(`📊 Verification Results:`);
    console.log(`   Total imported messages: ${totalResult.rows[0].total}`);
    console.log(`   Messages with encrypted text: ${encryptedResult.rows[0].encrypted}`);
    
    // Sample a few to verify they decrypt correctly
    console.log('🔍 DEBUG: Getting sample for decryption test...');
    const sampleResult = await client.query(`
      SELECT id, message_text, encrypted_message_text 
      FROM imported_messages 
      WHERE encrypted_message_text IS NOT NULL 
      AND encrypted_message_text LIKE 'enc:%'
      LIMIT 3
    `);
    
    console.log('\n🔍 Sample decryption verification:');
    for (const row of sampleResult.rows) {
      try {
        console.log(`🔍 DEBUG: Testing decryption for ID ${row.id}...`);
        const decryptedText = encryptionService.decrypt(row.encrypted_message_text);
        const matches = decryptedText === row.message_text;
        console.log(`   ID ${row.id}: ${matches ? '✅ MATCH' : '❌ MISMATCH'}`);
        if (!matches) {
          console.log(`     Original: "${row.message_text}"`);
          console.log(`     Decrypted: "${decryptedText}"`);
        }
      } catch (error) {
        console.log(`   ID ${row.id}: ❌ DECRYPT ERROR - ${error.message}`);
        console.error('🔍 DEBUG: Decryption error details:', error);
      }
    }
    
  } finally {
    console.log('🔍 DEBUG: Releasing verification client...');
    client.release();
  }
}

async function main() {
  try {
    console.log('🔍 DEBUG: Main function starting...');
    const result = await encryptImportedMessages();
    console.log('🔍 DEBUG: Encryption completed, starting verification...');
    await verifyEncryption();
    
    console.log('\n🎉 Encryption process completed successfully!');
    
  } catch (error) {
    console.error('💥 Script failed:', error.message);
    console.error('🔍 DEBUG: Full script error:', error);
    console.error('🔍 DEBUG: Stack trace:', error.stack);
    process.exit(1);
  } finally {
    console.log('🔍 DEBUG: Closing database pool...');
    await pool.end();
    console.log('🔍 DEBUG: Script finished');
  }
}

// Run the encryption
console.log('🔍 DEBUG: About to call main()...');
main();
