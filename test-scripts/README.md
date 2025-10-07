# SayWell Test Scripts

This directory contains test scripts to verify system health after making changes to the codebase.

## Available Tests

### 1. Basic Health Check (`basic-health-check.js`)
Tests core API endpoints and basic system functionality:
- Authentication endpoints
- Admin routes  
- SMS test routes
- Legal partner routes
- SMS safety protections

### 2. SMS Safety Test (`sms-safety-test.js`)
Specifically tests the SMS safety protections to ensure real phone numbers are blocked during development:
- Twilio service safety checks
- OTP service safety checks
- Tests approved vs real vs fake numbers

The Basic Health Check now also includes:
- **OTP System Tests**: Verifies all three OTP systems (User, Legal Signup, Legal Login)
- **Message History Tests**: Ensures +14708278275 has accessible message history across all search endpoints

### 3. Component Integrity Test (`component-integrity-test.js`)
Verifies the unified MessageHistory component consolidation:
- Checks that MessageHistory component exists
- Verifies all pages use the unified component
- Confirms duplicate code was removed
- Tests storage layer integrity

### 4. Emergency Switch Test (`emergency-switch-test.js`)
Comprehensive test for MessageRatioEmergencySwitch functionality:
- API endpoint integration tests
- Unit logic tests for ratio monitoring
- Emergency trigger and reset functionality
- System integration verification

### 5. Test Message Marking (`test-message-marking.js`)
Tests the system that prevents test messages from being saved to database:
- Validates test message identification and blocking

## How to Run Tests

### Run All Tests
```bash
./test-scripts/run-tests.sh
```

### Run Individual Tests
```bash
# Health check
node test-scripts/basic-health-check.js

# SMS safety
node test-scripts/sms-safety-test.js  

# Component integrity
node test-scripts/component-integrity-test.js

# Emergency switch (comprehensive)
node test-scripts/emergency-switch-test.js

# Test message marking
node test-scripts/test-message-marking.js

# TypeScript check
npm run check
```

## When to Run Tests

- **After any SMS-related changes** - Always run SMS safety tests
- **After component modifications** - Run component integrity tests
- **Before deployment** - Run all tests to ensure system health
- **After major refactoring** - Run full test suite

## Understanding Test Results

- **Green ✓** - Test passed
- **Red ✗** - Test failed (investigate before deploying)
- **Yellow ⚠️** - Warning or partial failure

## Test Requirements

- Tests require the development server to be running on `localhost:5000`
- NODE_ENV should be set to 'development' for SMS safety tests
- Database should be accessible for storage tests

## Adding New Tests

When adding new functionality, consider adding tests for:
- API endpoint accessibility
- Safety mechanisms (especially for SMS/external services)
- Component integration
- Data integrity

Each test should be self-contained and provide clear pass/fail indicators.