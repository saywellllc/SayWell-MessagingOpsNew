
import { Pool } from 'pg';

console.log('🔍 Step 1: Script starting...');
console.log('🔍 Step 2: Checking environment variables...');
console.log('DATABASE_URL exists:', !!process.env.DATABASE_URL);
console.log('DATABASE_URL length:', process.env.DATABASE_URL?.length || 0);

// Add a debugger breakpoint here
debugger;

async function testConnection() {
  console.log('🔍 Step 3: Entering testConnection function...');
  
  console.log('🔍 Step 4: Creating database pool...');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });
  
  console.log('🔍 Step 5: Pool created, attempting connection...');
  
  try {
    console.log('🔍 Step 6: Calling pool.connect()...');
    const client = await pool.connect();
    console.log('✅ Step 7: Database connection successful');
    
    console.log('🔍 Step 8: Executing query...');
    const result = await client.query('SELECT COUNT(*) FROM imported_messages');
    console.log('✅ Step 9: Query successful. Count:', result.rows[0].count);
    
    console.log('🔍 Step 10: Releasing client...');
    client.release();
    
    console.log('🔍 Step 11: Ending pool...');
    await pool.end();
    
    console.log('✅ Step 12: Test completed successfully');
  } catch (error) {
    console.error('❌ Error occurred at step:', error.message);
    console.error('Full error details:', error);
    console.error('Error stack:', error.stack);
    
    // Try to end the pool even if there was an error
    try {
      await pool.end();
    } catch (poolError) {
      console.error('❌ Error ending pool:', poolError.message);
    }
  }
}

console.log('🔍 Step 13: Calling testConnection...');
testConnection().then(() => {
  console.log('🔍 Step 14: testConnection promise resolved');
  process.exit(0);
}).catch((error) => {
  console.error('❌ Step 14: testConnection promise rejected:', error);
  process.exit(1);
});
