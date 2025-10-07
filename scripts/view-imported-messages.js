
/**
 * View Imported Messages Utility
 * 
 * This script allows you to query and view imported message data
 */

import { Pool } from 'pg';

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

/**
 * View imported messages
 * @param {number} limit - Number of messages to display
 * @param {string} batchId - Optional batch ID filter
 */
async function viewImportedMessages(limit = 10, batchId = null) {
  const client = await pool.connect();
  
  try {
    console.log('📋 Viewing imported messages...\n');
    
    let query = `
      SELECT 
        id,
        msg_date,
        message_text,
        from_phone,
        to_phone,
        relationship_id,
        sender_id,
        receiver_id,
        import_batch,
        imported_at
      FROM imported_messages
    `;
    
    const params = [];
    
    if (batchId) {
      query += ` WHERE import_batch = $1`;
      params.push(batchId);
    }
    
    query += ` ORDER BY msg_date DESC LIMIT $${params.length + 1}`;
    params.push(limit);
    
    const result = await client.query(query, params);
    
    if (result.rows.length === 0) {
      console.log('❌ No imported messages found');
      if (batchId) {
        console.log(`   (for batch: ${batchId})`);
      }
      return;
    }
    
    console.log(`📊 Found ${result.rows.length} messages:`);
    console.log('─'.repeat(100));
    
    result.rows.forEach((msg, index) => {
      console.log(`${index + 1}. [${msg.msg_date.toLocaleString()}] ${msg.from_phone} → ${msg.to_phone}`);
      console.log(`   Message: ${msg.message_text}`);
      console.log(`   Batch: ${msg.import_batch} | Rel ID: ${msg.relationship_id} | Imported: ${msg.imported_at.toLocaleString()}`);
      console.log('');
    });
    
    // Show batch statistics
    const batchStats = await client.query(`
      SELECT import_batch, COUNT(*) as count 
      FROM imported_messages 
      GROUP BY import_batch 
      ORDER BY imported_at DESC
    `);
    
    if (batchStats.rows.length > 0) {
      console.log('📊 Import batches:');
      batchStats.rows.forEach(batch => {
        console.log(`   ${batch.import_batch}: ${batch.count} messages`);
      });
    }
    
  } catch (error) {
    console.error('❌ Error viewing messages:', error.message);
  } finally {
    client.release();
  }
}

async function main() {
  try {
    const limit = parseInt(process.argv[2]) || 10;
    const batchId = process.argv[3];
    
    await viewImportedMessages(limit, batchId);
    
  } catch (error) {
    console.error('💥 View script failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Run the viewer
main();
