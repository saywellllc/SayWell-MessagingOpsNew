
#!/usr/bin/env node
/**
 * Child Nickname Functionality Test
 * Tests the complete flow of creating, updating, and retrieving children with nicknames
 */

import { db } from './server/db.js';
import { storage } from './server/storage.js';
import { phoneFormatToStore } from './shared/phoneUtils.js';

const colors = {
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m'
};

function log(color, message) {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

async function testChildNickname() {
  log('blue', '\n🧪 Testing Child Nickname Functionality...\n');
  
  let passed = 0;
  let total = 0;
  const testPhone = phoneFormatToStore('+19999999999');

  try {
    // Test 1: Create child with nickname
    total++;
    log('yellow', '📝 Test 1: Creating child with nickname...');
    const childWithNickname = await storage.createUserChild({
      parentPhone: testPhone,
      childName: 'Elizabeth',
      childAge: 10,
      childNickname: 'Lizzie',
      isActive: true
    });

    if (childWithNickname && childWithNickname.id) {
      log('green', `  ✓ Created child with ID: ${childWithNickname.id}`);
      log('green', `  ✓ Name: ${childWithNickname.childName}`);
      log('green', `  ✓ Nickname: ${childWithNickname.childNickname}`);
      passed++;
    } else {
      log('red', '  ✗ Failed to create child with nickname');
    }

    // Test 2: Create child without nickname
    total++;
    log('yellow', '\n📝 Test 2: Creating child without nickname...');
    const childWithoutNickname = await storage.createUserChild({
      parentPhone: testPhone,
      childName: 'Michael',
      childAge: 8,
      childNickname: null,
      isActive: true
    });

    if (childWithoutNickname && childWithoutNickname.id) {
      log('green', `  ✓ Created child with ID: ${childWithoutNickname.id}`);
      log('green', `  ✓ Name: ${childWithoutNickname.childName}`);
      log('green', `  ✓ Nickname: ${childWithoutNickname.childNickname || 'null'}`);
      passed++;
    } else {
      log('red', '  ✗ Failed to create child without nickname');
    }

    // Test 3: Retrieve children and verify structure
    total++;
    log('yellow', '\n📝 Test 3: Retrieving children...');
    const children = await storage.getUserChildren(testPhone);

    log('blue', `  Found ${children.length} children`);
    
    const lizzie = children.find(c => c.name === 'Elizabeth');
    const michael = children.find(c => c.name === 'Michael');

    if (lizzie && lizzie.nickname === 'Lizzie' && michael && (michael.nickname === null || michael.nickname === undefined)) {
      log('green', '  ✓ Retrieved children with correct nickname data');
      log('green', `    - Elizabeth (nickname: ${lizzie.nickname})`);
      log('green', `    - Michael (nickname: ${michael.nickname || 'none'})`);
      passed++;
    } else {
      log('red', '  ✗ Failed to retrieve correct nickname data');
      if (lizzie) log('yellow', `    Elizabeth nickname: ${lizzie.nickname}`);
      if (michael) log('yellow', `    Michael nickname: ${michael.nickname}`);
      log('yellow', `    Full lizzie object: ${JSON.stringify(lizzie)}`);
      log('yellow', `    Full michael object: ${JSON.stringify(michael)}`);
    }

    // Test 4: Update child nickname
    total++;
    log('yellow', '\n📝 Test 4: Updating child nickname...');
    if (childWithoutNickname) {
      await storage.updateUserChild(childWithoutNickname.id, {
        childName: 'Michael',
        childAge: 8,
        childNickname: 'Mike'
      });

      const updatedChildren = await storage.getUserChildren(testPhone);
      const updatedMichael = updatedChildren.find(c => c.name === 'Michael');

      if (updatedMichael && updatedMichael.nickname === 'Mike') {
        log('green', '  ✓ Successfully updated nickname to "Mike"');
        passed++;
      } else {
        log('red', '  ✗ Failed to update nickname');
        log('yellow', `    Found nickname: ${updatedMichael?.nickname}`);
      }
    }

    // Test 5: Database column exists
    total++;
    log('yellow', '\n📝 Test 5: Verifying database schema...');
    const result = await db.execute(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'user_children' 
      AND column_name = 'child_nickname'
    `);

    const rows = Array.isArray(result) ? result : result.rows || [];
    if (rows.length > 0) {
      log('green', '  ✓ Database column "child_nickname" exists');
      log('green', `    Type: ${rows[0].data_type}`);
      passed++;
    } else {
      log('red', '  ✗ Database column "child_nickname" not found');
    }

    // Cleanup
    log('yellow', '\n🧹 Cleaning up test data...');
    if (childWithNickname) await storage.deleteUserChild(childWithNickname.id);
    if (childWithoutNickname) await storage.deleteUserChild(childWithoutNickname.id);
    log('green', '  ✓ Test data cleaned up');

  } catch (error) {
    log('red', `\n❌ Test Error: ${error.message}`);
    console.error(error);
  }

  // Summary
  log('blue', '\n📊 Test Summary:');
  log(passed === total ? 'green' : 'yellow', `${passed}/${total} tests passed`);
  
  if (passed === total) {
    log('green', '🎉 All child nickname tests passed!');
    process.exit(0);
  } else {
    log('yellow', '⚠️  Some tests failed. Review the output above.');
    process.exit(1);
  }
}

// Run the test
testChildNickname().catch(error => {
  log('red', `💥 Test crashed: ${error.message}`);
  console.error(error);
  process.exit(1);
});
