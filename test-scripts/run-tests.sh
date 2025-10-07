#!/bin/bash

# SayWell Test Runner
# Run this script after making changes to verify system health

echo "🧪 SayWell Test Suite"
echo "===================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Track test results
TESTS_PASSED=0
TESTS_TOTAL=0

run_test() {
    local test_name="$1"
    local test_command="$2"
    
    echo -e "\n${BLUE}🔍 Running: $test_name${NC}"
    TESTS_TOTAL=$((TESTS_TOTAL + 1))
    
    if eval "$test_command"; then
        echo -e "${GREEN}✓ $test_name: PASSED${NC}"
        TESTS_PASSED=$((TESTS_PASSED + 1))
    else
        echo -e "${RED}✗ $test_name: FAILED${NC}"
    fi
}

# Basic Health Checks
echo -e "\n${BLUE}📊 Basic Health Checks${NC}"
run_test "Health Check" "node basic-health-check.js"

# SMS Safety Tests
echo -e "\n${BLUE}🛡️  SMS Safety Tests${NC}"
run_test "SMS Safety" "node sms-safety-test.js"

# Component Integrity Tests
echo -e "\n${BLUE}🧩 Component Integrity Tests${NC}"
run_test "Component Integrity" "node component-integrity-test.js"

# Emergency Switch Tests
echo -e "\n${BLUE}🚨 Emergency Switch Tests${NC}"
run_test "Emergency Switch (Comprehensive)" "node emergency-switch-test.js"

# Test Message Marking
echo -e "\n${BLUE}🧪 Test Message Marking${NC}"
run_test "Test Message Marking" "node test-message-marking.js"

# TypeScript Check
echo -e "\n${BLUE}📝 TypeScript Check${NC}"
run_test "TypeScript Compilation" "npm run check"

# Summary
echo -e "\n${BLUE}📊 Test Summary${NC}"
echo "===================="
if [ $TESTS_PASSED -eq $TESTS_TOTAL ]; then
    echo -e "${GREEN}🎉 All tests passed! ($TESTS_PASSED/$TESTS_TOTAL)${NC}"
    echo -e "${GREEN}✅ System is healthy and ready for deployment${NC}"
    exit 0
else
    echo -e "${YELLOW}⚠️  Some tests failed: $TESTS_PASSED/$TESTS_TOTAL passed${NC}"
    echo -e "${YELLOW}🔧 Review the failures above before deploying${NC}"
    exit 1
fi