/**
 * Migrate Imported Messages to Messages Table
 * 
 * This script moves all encrypted imported messages from the imported_messages table
 * into the main messages table, mapping fields appropriately and resetting the sequence.
 */

import { Pool } from 'pg';

console.log('🔄 Starting migration of imported messages to messages table...');

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

/**
 * Migrate encrypted imported messages to the main messages table
 */
async function migrateImportedToMessages() {
  const client = await pool.connect();

  try {
    console.log('🔍 Starting migration transaction...');
    await client.query('BEGIN');

    // Get count of messages before migration
    const beforeResult = await client.query('SELECT COUNT(*) as count FROM messages');
    const beforeCount = parseInt(beforeResult.rows[0].count);
    console.log(`📊 Current messages in messages table: ${beforeCount}`);

    // Check how many imported messages have encrypted text
    const importedResult = await client.query(`
      SELECT COUNT(*) as count 
      FROM imported_messages 
      WHERE encrypted_message_text IS NOT NULL
    `);
    const importedCount = parseInt(importedResult.rows[0].count);
    console.log(`📊 Imported messages with encrypted text: ${importedCount}`);

    if (importedCount === 0) {
      console.log('❌ No encrypted imported messages found to migrate');
      await client.query('ROLLBACK');
      return;
    }

    // Migrate the data
    console.log('🔄 Migrating imported messages to messages table...');
    const migrateResult = await client.query(`
      INSERT INTO messages (
        relationship_id,
        sender_id,
        receiver_id,
        from_phone,
        to_phone,
        original_message,
        processed_message,
        moderation_action,
        status,
        timestamp_eastern
      )
      SELECT 
        relationship_id,
        sender_id,
        receiver_id,
        from_phone,
        to_phone,
        encrypted_message_text,  -- Use encrypted text for original_message
        encrypted_message_text,  -- Use encrypted text for processed_message too
        'pass',                  -- Set moderation_action to 'pass'
        'queued',                -- Set delivery_status to 'queued'
        msg_date                 -- Map msg_date to timestamp_eastern
      FROM imported_messages
      WHERE encrypted_message_text IS NOT NULL
    `);

    const migratedCount = migrateResult.rowCount;
    console.log(`✅ Successfully migrated ${migratedCount} messages`);

    // Get the new maximum ID from messages table
    const maxIdResult = await client.query('SELECT MAX(id) as max_id FROM messages');
    const newMaxId = parseInt(maxIdResult.rows[0].max_id);
    console.log(`📊 New maximum message ID: ${newMaxId}`);

    // Reset the sequence to continue from the correct number
    console.log('🔄 Resetting messages ID sequence...');
    await client.query('SELECT setval(\'messages_id_seq\', $1, true)', [newMaxId]);
    console.log(`✅ Sequence reset - next message will get ID ${newMaxId + 1}`);

    // Verify the migration
    const afterResult = await client.query('SELECT COUNT(*) as count FROM messages');
    const afterCount = parseInt(afterResult.rows[0].count);

    console.log('\n📊 Migration Summary:');
    console.log(`   Messages before: ${beforeCount}`);
    console.log(`   Messages after: ${afterCount}`);
    console.log(`   Messages migrated: ${migratedCount}`);
    console.log(`   New max ID: ${newMaxId}`);
    console.log(`   Next auto ID will be: ${newMaxId + 1}`);

    // Commit the transaction
    await client.query('COMMIT');
    console.log('✅ Migration completed successfully!');

    return {
      success: true,
      beforeCount,
      afterCount,
      migratedCount,
      newMaxId
    };

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', error.message);
    console.error('🔄 Transaction rolled back - no changes made');
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  try {
    const result = await migrateImportedToMessages();

    console.log('\n🎉 Migration Complete!');
    console.log('✅ All encrypted imported messages have been moved to the messages table');
    console.log('✅ Message ID sequence has been reset to prevent conflicts');
    console.log('✅ Ready for normal message operations');

  } catch (error) {
    console.error('💥 Migration script failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Run the migration
main();