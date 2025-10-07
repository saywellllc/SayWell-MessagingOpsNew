#!/usr/bin/env node

/**
 * Component Integrity Test Script
 * Tests that the unified MessageHistory component works correctly
 */

import fs from 'fs';
import path from 'path';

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

function checkFileExists(filePath) {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}

function checkImportInFile(filePath, importName) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return content.includes(importName);
  } catch {
    return false;
  }
}

async function testComponentConsolidation() {
  log('blue', '\n🔧 Testing Component Consolidation...');
  
  let passed = 0;
  let total = 0;
  
  // Test 1: MessageHistory component exists
  total++;
  const messageHistoryExists = checkFileExists('../client/src/components/MessageHistory.tsx');
  if (messageHistoryExists) {
    log('green', '  ✓ MessageHistory component exists');
    passed++;
  } else {
    log('red', '  ✗ MessageHistory component missing');
  }
  
  // Test 2: User messages page uses MessageHistory
  total++;
  const userMessagesUsesComponent = checkImportInFile('../client/src/pages/user-messages.tsx', 'MessageHistory');
  if (userMessagesUsesComponent) {
    log('green', '  ✓ User messages page uses MessageHistory component');
    passed++;
  } else {
    log('red', '  ✗ User messages page does not import MessageHistory');
  }
  
  // Test 3: Legal dashboard uses MessageHistory
  total++;
  const legalDashboardUsesComponent = checkImportInFile('../client/src/pages/legal-dashboard.tsx', 'MessageHistory');
  if (legalDashboardUsesComponent) {
    log('green', '  ✓ Legal dashboard uses MessageHistory component');
    passed++;
  } else {
    log('red', '  ✗ Legal dashboard does not import MessageHistory');
  }
  
  // Test 4: Message search uses MessageHistory
  total++;
  const messageSearchUsesComponent = checkImportInFile('../client/src/pages/message-search.tsx', 'MessageHistory');
  if (messageSearchUsesComponent) {
    log('green', '  ✓ Message search page uses MessageHistory component');
    passed++;
  } else {
    log('red', '  ✗ Message search page does not import MessageHistory');
  }
  
  // Test 5: Check that duplicate code was removed (no more inline message displays)
  total++;
  const userMessagesNoDuplicates = !checkImportInFile('../client/src/pages/user-messages.tsx', 'Badge className={getModerationBadgeColor');
  if (userMessagesNoDuplicates) {
    log('green', '  ✓ User messages page: Duplicate message display code removed');
    passed++;
  } else {
    log('yellow', '  ⚠️  User messages page: May still contain duplicate code');
  }
  
  return { passed, total };
}

async function testStorageIntegrity() {
  log('blue', '\n💾 Testing Storage Layer Integrity...');
  
  let passed = 0;
  let total = 0;
  
  // Test 1: Storage file exists
  total++;
  const storageExists = checkFileExists('../server/storage.ts');
  if (storageExists) {
    log('green', '  ✓ Storage layer exists');
    passed++;
  } else {
    log('red', '  ✗ Storage layer missing');
  }
  
  // Test 2: Enhanced message retrieval methods exist
  total++;
  const hasEnhancedQueries = checkImportInFile('../server/storage.ts', 'getMessagesByPhoneAndDateRange');
  if (hasEnhancedQueries) {
    log('green', '  ✓ Enhanced message retrieval methods present');
    passed++;
  } else {
    log('yellow', '  ⚠️  Enhanced message retrieval methods may be missing');
  }
  
  return { passed, total };
}

async function runComponentIntegrityTests() {
  log('blue', '🧩 Starting Component Integrity Tests...\n');
  
  let totalPassed = 0;
  let totalTests = 0;
  
  // Test component consolidation
  const componentResults = await testComponentConsolidation();
  totalPassed += componentResults.passed;
  totalTests += componentResults.total;
  
  // Test storage integrity
  const storageResults = await testStorageIntegrity();
  totalPassed += storageResults.passed;
  totalTests += storageResults.total;
  
  // Summary
  log('blue', '\n📊 Component Integrity Test Summary:');
  log(totalPassed === totalTests ? 'green' : 'yellow', `${totalPassed}/${totalTests} integrity tests passed`);
  
  if (totalPassed === totalTests) {
    log('green', '🎉 All component integrity tests passed!');
    process.exit(0);
  } else {
    log('yellow', '⚠️  Some component integrity issues detected.');
    process.exit(1);
  }
}

// Run the integrity tests
runComponentIntegrityTests().catch(error => {
  log('red', `💥 Component integrity test crashed: ${error.message}`);
  process.exit(1);
});