
/**
 * Reset Development Database
 * 
 * WARNING: This will delete user data but preserve admin_users, proxy_numbers, and system_logs!
 * Only use in development environments.
 */

import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function resetDatabase() {
  const client = await pool.connect();

  try {
    console.log('⚠️  WARNING: This will delete user data from your database!');
    console.log('✅ Will PRESERVE: admin_users, proxy_numbers, system_logs');
    console.log('🔄 Starting database reset...\n');

    await client.query('BEGIN');

    // Delete in order to respect foreign key constraints
    console.log('🗑️  Deleting pending approvals...');
    await client.query('DELETE FROM pending_approvals');

    console.log('🗑️  Deleting messages...');
    await client.query('DELETE FROM messages');

    console.log('🗑️  Deleting imported messages...');
    await client.query('DELETE FROM imported_messages');

    console.log('🗑️  Deleting blocked messages...');
    await client.query('DELETE FROM blocked_messages');

    console.log('🗑️  Deleting relationships...');
    await client.query('DELETE FROM relationships');

    console.log('🗑️  Deleting user profiles...');
    await client.query('DELETE FROM user_profiles');

    console.log('🗑️  Deleting user blocked topics...');
    await client.query('DELETE FROM user_blocked_topics');

    console.log('🗑️  Deleting user children...');
    await client.query('DELETE FROM user_children');

    console.log('🗑️  Deleting user OTPs...');
    await client.query('DELETE FROM user_otps');

    console.log('🗑️  Deleting users...');
    await client.query('DELETE FROM users');

    console.log('🗑️  Deleting lawyer OTPs...');
    await client.query('DELETE FROM lawyer_otps');

    console.log('🗑️  Deleting lawyers...');
    await client.query('DELETE FROM lawyers');

    // Reset sequences for deleted tables only
    console.log('🔄 Resetting ID sequences for purged tables...');
    await client.query('ALTER SEQUENCE messages_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE relationships_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE users_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE user_profiles_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE pending_approvals_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE blocked_messages_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE user_blocked_topics_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE user_children_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE user_otps_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE lawyer_otps_id_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE lawyers_id_seq RESTART WITH 1');

    await client.query('COMMIT');

    console.log('\n✅ Database reset complete!');
    console.log('📊 User data purged, admin tables preserved');
    console.log('✅ Preserved: admin_users, proxy_numbers, system_logs');

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Reset failed:', error.message);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

// Run the reset
resetDatabase()
  .then(() => {
    console.log('\n🎉 Ready for fresh data!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('💥 Reset script failed:', error);
    process.exit(1);
  });
