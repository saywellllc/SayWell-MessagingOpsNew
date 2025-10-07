
/**
 * CSV Message Data Upload Utility
 * 
 * This script imports CSV message data into the imported_messages table,
 * converting the date format to proper PostgreSQL timestamps.
 */

import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse';

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

/**
 * Parse CSV date format (M/D/YY H:mm) to PostgreSQL timestamp
 * @param {string} dateStr - Date string like "9/2/25 15:36"
 * @returns {Date} - Parsed date object
 */
function parseCSVDate(dateStr) {
  if (!dateStr || dateStr.trim() === '') {
    return null;
  }
  
  try {
    // Parse format like "9/2/25 15:36"
    const [datePart, timePart] = dateStr.trim().split(' ');
    const [month, day, year] = datePart.split('/');
    
    // Convert 2-digit year to 4-digit (assuming 20xx)
    const fullYear = parseInt(year) < 50 ? `20${year}` : `19${year}`;
    
    if (timePart) {
      const [hour, minute] = timePart.split(':');
      return new Date(fullYear, month - 1, day, hour, minute);
    } else {
      return new Date(fullYear, month - 1, day);
    }
  } catch (error) {
    console.error(`Error parsing date: ${dateStr}`, error);
    return null;
  }
}

/**
 * Import CSV data into the database
 * @param {string} csvFilePath - Path to the CSV file
 * @param {string} batchId - Optional batch identifier
 */
async function importCSVData(csvFilePath, batchId = null) {
  let client;
  
  try {
    console.log('🚀 Starting CSV import...');
    
    // Read and parse CSV file
    if (!fs.existsSync(csvFilePath)) {
      throw new Error(`CSV file not found: ${csvFilePath}`);
    }
    
    const csvData = fs.readFileSync(csvFilePath, 'utf-8');
    
    return new Promise(async (resolve, reject) => {
      try {
        // Get client connection inside the promise
        client = await pool.connect();
        
        parse(csvData, {
          columns: true,
          skip_empty_lines: true,
          trim: true
        }, async (err, data) => {
          if (err) {
            reject(err);
            return;
          }
          
          try {
            await client.query('BEGIN');
            
            console.log(`📊 Found ${data.length} records to import`);
            
            let importedCount = 0;
            let skippedCount = 0;
            
            for (const record of data) {
              // Skip empty rows or rows with missing required data
              if (!record.msgDate || !record.MessageText || !record.from_phone || !record.to_phone) {
                console.log(`⏭️  Skipping empty row`);
                skippedCount++;
                continue;
              }
              
              const parsedDate = parseCSVDate(record.msgDate);
              if (!parsedDate) {
                console.log(`⚠️  Skipping row with invalid date: ${record.msgDate}`);
                skippedCount++;
                continue;
              }
              
              // Insert into imported_messages table
              await client.query(`
                INSERT INTO imported_messages (
                  msg_date, 
                  message_text, 
                  from_phone, 
                  to_phone, 
                  relationship_id, 
                  sender_id, 
                  receiver_id, 
                  import_batch
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
              `, [
                parsedDate,
                record.MessageText,
                record.from_phone,
                record.to_phone,
                record.releationship_id ? parseInt(record.releationship_id) : null,
                record.sender_id ? parseInt(record.sender_id) : null,
                record.receiver_id ? parseInt(record.receiver_id) : null,
                batchId || `import_${new Date().toISOString()}`
              ]);
              
              importedCount++;
            }
            
            await client.query('COMMIT');
            
            console.log('✅ CSV import completed successfully!');
            console.log(`📈 Import Summary:`);
            console.log(`   Total rows processed: ${data.length}`);
            console.log(`   Successfully imported: ${importedCount}`);
            console.log(`   Skipped rows: ${skippedCount}`);
            
            resolve({
              success: true,
              totalRows: data.length,
              importedCount: importedCount,
              skippedCount: skippedCount,
              batchId: batchId || `import_${new Date().toISOString()}`
            });
            
          } catch (error) {
            try {
              await client.query('ROLLBACK');
            } catch (rollbackError) {
              console.error('❌ Rollback failed:', rollbackError.message);
            }
            console.error('❌ Import failed:', error.message);
            reject(error);
          } finally {
            // Release client inside the parse callback
            if (client) {
              client.release();
            }
          }
        });
        
      } catch (connectionError) {
        console.error('❌ Database connection failed:', connectionError.message);
        reject(connectionError);
      }
    });
    
  } catch (error) {
    console.error('❌ CSV import setup failed:', error.message);
    throw error;
  }
}

async function main() {
  try {
    const csvFile = process.argv[2];
    const batchId = process.argv[3];
    
    if (!csvFile) {
      console.error('❌ Please provide a CSV file path');
      console.error('Usage: node scripts/upload-csv-messages.js <csv-file> [batch-id]');
      console.error('Example: node scripts/upload-csv-messages.js attached_assets/Mock-conv.csv demo_batch_1');
      process.exit(1);
    }
    
    if (!fs.existsSync(csvFile)) {
      console.error(`❌ CSV file not found: ${csvFile}`);
      
      // List available CSV files in common directories
      const commonDirs = ['attached_assets', '.', 'data'];
      console.error('\nAvailable CSV files:');
      
      for (const dir of commonDirs) {
        if (fs.existsSync(dir)) {
          const csvFiles = fs.readdirSync(dir).filter(f => f.endsWith('.csv'));
          if (csvFiles.length > 0) {
            console.error(`\nIn ${dir}/:`);
            csvFiles.forEach(f => {
              console.error(`  - ${path.join(dir, f)}`);
            });
          }
        }
      }
      
      process.exit(1);
    }
    
    console.log(`📁 Using CSV file: ${csvFile}`);
    if (batchId) {
      console.log(`🏷️  Batch ID: ${batchId}`);
    }
    
    const result = await importCSVData(csvFile, batchId);
    
    console.log('\n🎉 Import Complete!');
    console.log(`   Batch ID: ${result.batchId}`);
    
    // Wait a moment before closing pool to ensure all operations complete
    await new Promise(resolve => setTimeout(resolve, 1000));
    
  } catch (error) {
    console.error('💥 Import script failed:', error.message);
    console.error('💥 Full error:', error);
    process.exit(1);
  } finally {
    try {
      console.log('🔌 Closing database pool...');
      await pool.end();
      console.log('✅ Database pool closed successfully');
    } catch (poolError) {
      console.error('⚠️ Error closing database pool:', poolError.message);
    }
  }
}

// Run the import
main();
