
# SayWell Development Governance

This document serves as the single source of truth for development standards, security practices, and architectural decisions in the SayWell project.

---

## 1. Services Registry

### Core Services

#### Encryption Services
- **Location**: `server/services/deterministicEncryption.ts` and `server/services/encryption.ts`
- **Usage**: 
  - `deterministicEncryptionService` - For searchable fields (phone numbers)
  - `encryptionService` - For sensitive data that doesn't need exact matching
- **Rule**: NEVER write new encryption functions - always use these services

#### OTP Service
- **Location**: `server/services/otpService.ts`
- **Usage**: OTP generation and verification for user/lawyer authentication
- **Dev Mode**: OTP_DEV_MODE=1 bypasses verification (development only)

#### OpenAI Service
- **Location**: `server/services/openai.ts`
- **Usage**: GPT-4o for content moderation and message analysis
- **Rule**: Use existing moderation functions, don't create new AI integrations

#### Twilio Service
- **Location**: `server/services/twilio.ts`
- **Usage**: SMS sending, proxy number management, message delivery
- **Rule**: All SMS operations go through this service

#### Approval Service
- **Location**: `server/services/approvalService.ts`
- **Usage**: Handles pending message approvals and token generation
- **Rule**: Use for all approval workflows

#### Message Context Service
- **Location**: `server/services/messageContext.ts`
- **Usage**: Provides conversation history and user context to AI
- **Rule**: Use when building context for moderation

#### Blocked Topics Service
- **Location**: `server/services/blockedTopics.ts`
- **Usage**: Manages user-defined blocked topics
- **Rule**: Use existing blocked topics system, don't create new filtering

#### Emergency Switch Service
- **Location**: `server/services/messageRatioEmergencySwitch.ts`
- **Usage**: Monitors and triggers emergency measures for message patterns
- **Rule**: Don't bypass or create alternative emergency systems

#### Deployment Safety Service
- **Location**: `server/services/deploymentSafety.ts`
- **Usage**: Detects dangerous production configurations
- **Rule**: Critical for preventing production incidents

### External Services
- **Twilio**: SMS proxy and messaging infrastructure
- **OpenAI**: GPT-4o for content moderation
- **PostgreSQL**: Primary database storage
- **Drizzle ORM**: Database operations and migrations

---

## 2. Security & Encryption

### Encryption Methods

#### Deterministic Encryption (Searchable)
- **Service**: `deterministicEncryptionService`
- **Location**: `server/services/deterministicEncryption.ts`
- **Purpose**: Enables database lookups (WHERE clauses)
- **How it works**: Same input ALWAYS produces same encrypted output
- **Identifier**: Values start with `det:`
- **Use for**: Phone numbers, email addresses, any searchable field

#### Random IV Encryption (Maximum Security)
- **Service**: `encryptionService`
- **Location**: `server/services/encryption.ts`
- **Purpose**: Maximum security for non-searchable data
- **How it works**: Same input produces DIFFERENT encrypted output each time
- **Identifier**: Format is `[random_iv]:[encrypted_data]`
- **Use for**: Message content, topic descriptions, child names/nicknames

### Field Encryption Table

| Table | Field | Encryption Type | Reason |
|-------|-------|----------------|---------|
| user_profiles | phoneNumber | DETERMINISTIC | Need to lookup by phone |
| relationships | parentAPhone | DETERMINISTIC | Need to find relationships |
| relationships | parentBPhone | DETERMINISTIC | Need to find relationships |
| users | phone_number | DETERMINISTIC | Need to find users by phone |
| messages | original_message | RANDOM IV | Never search message content |
| messages | processed_message | RANDOM IV | Never search message content |
| user_blocked_topics | parentPhone | DETERMINISTIC | Need to find by phone |
| user_blocked_topics | topicName | RANDOM IV | Topic content is private |
| user_blocked_topics | topicDescription | RANDOM IV | Topic content is private |
| user_children | parentPhone | DETERMINISTIC | Need to find by phone |
| user_children | childName | RANDOM IV | Child name is private |
| user_children | childNickname | RANDOM IV | Child nickname is private |
| pending_approvals | fromPhone | DETERMINISTIC | Need to find approvals by phone |
| pending_approvals | toPhone | DETERMINISTIC | Need to find approvals by phone |
| pending_approvals | originalMessage | RANDOM IV | Message content is private |
| pending_approvals | suggestedRewrite | RANDOM IV | Message content is private |

### Field Name Mapping Reference

**TypeScript Schema ↔ Database Columns ↔ Frontend**

When working across layers, ALWAYS use the TypeScript schema field names as defined in `shared/schema.ts`. Drizzle ORM handles the mapping to snake_case database columns automatically.

| Entity | TypeScript Field (USE THIS) | Database Column (Auto-mapped) |
|--------|----------------------------|-------------------------------|
| userChildren | childName | child_name |
| userChildren | childAge | child_age |
| userChildren | childNickname | child_nickname |
| userChildren | parentPhone | parent_phone |
| userChildren | addedAt | added_at |
| userChildren | isActive | is_active |
| userBlockedTopics | parentPhone | parent_phone |
| userBlockedTopics | topicName | topic_name |
| userBlockedTopics | topicDescription | topic_description |
| userProfiles | phoneNumber | phone_number |
| userProfiles | acceptsMediaContent | accepts_media_content |
| userProfiles | displayName | display_name |
| userProfiles | attorneyId | attorney_id |
| relationships | parentAPhone | parent_a_phone |
| relationships | parentBPhone | parent_b_phone |
| relationships | proxyNumber | proxy_number |
| relationships | isTalkBackMode | is_talkback_mode |
| messages | twilioMessageId | twilio_sid |
| messages | originalMessage | original_message |
| messages | finalMessage | processed_message |
| messages | deliveryStatus | status |

### Field Name Verification Rules

**Before writing ANY code that touches database fields:**

1. **Open `shared/schema.ts`** and find the table definition
2. **Use the TypeScript property name** from the schema (e.g., `childNickname`)
3. **NEVER use snake_case** in TypeScript code (e.g., `child_nickname`)
4. **NEVER invent new field names** - always reference the schema

**Example - CORRECT:**
```typescript
// ✅ Uses schema field names
const child = {
  childName: "Emma",
  childNickname: "Em",
  parentPhone: phoneNumber
};

// ✅ Decryption uses schema field names
return {
  ...child,
  childName: this.safeDecrypt(child.childName),
  childNickname: child.childNickname ? this.safeDecrypt(child.childNickname) : null
};
```

**Example - INCORRECT:**
```typescript
// ❌ WRONG - uses database column names
const child = {
  child_name: "Emma",
  child_nickname: "Em",
  parent_phone: phoneNumber
};

// ❌ WRONG - invents new field names
return {
  ...child,
  name: this.safeDecrypt(child.childName),
  nickname: child.childNickname ? this.safeDecrypt(child.childNickname) : null
};
```

### Critical Encryption Rules

**ALWAYS use deterministic encryption for:**
```typescript
// Phone numbers in user profiles
const encrypted = deterministicEncryptionService.encryptDeterministic(phoneNumber);

// Phone numbers in relationships
const encryptedParentA = deterministicEncryptionService.encryptDeterministic(parentAPhone);

// Any field you need to search by
const encryptedField = deterministicEncryptionService.encryptDeterministic(searchableData);
```

**ALWAYS use random IV encryption for:**
```typescript
// Message content
const encryptedMessage = encryptionService.encrypt(messageText);

// Sensitive data that doesn't need searching
const encryptedData = encryptionService.encrypt(sensitiveInfo);
```

**When reading encrypted data:**
```typescript
// Phone numbers always use deterministic encryption
const decryptedPhone = deterministicEncryptionService.decryptDeterministic(encryptedPhone);

// Message content uses random IV encryption
const decryptedMessage = encryptionService.decrypt(encryptedMessage);

// Mixed encryption handling (for backward compatibility)
if (encryptedData.startsWith('det:') || encryptedData.startsWith('enc:')) {
  decryptedPhone = deterministicEncryptionService.decryptDeterministic(encryptedData);
}
```

### Security Measures

#### Authentication & Sessions
- **Secure Sessions**: 4-hour timeout, HTTP-only cookies, SameSite protection
- **Timing-Safe Comparison**: Prevents timing attacks using `encryptionService.safeCompare()`
- **Session Binding**: IP address tracking and login time validation
- **Auto-Logout**: Sessions expire after 4 hours of inactivity

#### Data Encryption
- **AES-256-CBC Encryption**: All phone numbers and messages encrypted at rest
- **Proper IV Usage**: Random 16-byte initialization vectors for each encryption
- **32-byte Encryption Key**: Cryptographically secure key from environment variable
- **No Key Derivation**: Uses provided ENCRYPTION_KEY directly

#### HTTP Security Headers
- **Helmet.js Integration**: Sets security headers automatically
- **Content Security Policy**: Restricts script and resource loading
- **HSTS**: Forces HTTPS in production with 1-year max-age
- **X-Frame-Options**: Prevents clickjacking attacks

#### Audit Logging
- **Login Tracking**: All login attempts logged with IP addresses
- **Failed Attempts**: Security events logged for monitoring
- **Session Details**: Login time and IP stored in session

---

## 3. Code Patterns & Standards

### Phone Number Handling

**Storage Format:**
```typescript
// ALWAYS use deterministicEncryptionService for phone numbers
const encryptedPhone = deterministicEncryptionService.encryptDeterministic(phoneNumber);
```

**Display Format:**
```typescript
// Use shared utility for consistent formatting
import { phoneFormatToDisplay } from '@/shared/phoneUtils';
const displayPhone = phoneFormatToDisplay(phoneNumber); // Returns: XXX-XXX-XXXX
```

**Database Lookups:**
```typescript
// ALWAYS encrypt before querying
const encryptedPhone = deterministicEncryptionService.encryptDeterministic(phoneNumber);
const user = await db.query.userProfiles.findFirst({
  where: eq(userProfiles.phoneNumber, encryptedPhone)
});
```

### Error Handling

**API Responses:**
```typescript
// Consistent error format
return res.status(400).json({ 
  error: 'Description of what went wrong',
  success: false 
});

// Success format
return res.status(200).json({ 
  success: true,
  data: result 
});
```

**Logging:**
```typescript
// Use console with emoji prefixes for visibility
console.log('✅ Success message');
console.error('❌ Error message');
console.log('🔍 Debug info');
console.log('🔐 Security event');
```

### Common Pitfalls to Avoid

1. **DON'T** use `encryptionService.encrypt()` for phone numbers
2. **DON'T** compare encrypted values directly - they won't match
3. **DON'T** assume all encrypted data uses the same method
4. **DON'T** create new services for existing functionality
5. **DO** check encryption type when decrypting unknown data
6. **DO** use existing services before writing new code
7. **DO** reference this governance document for all major changes

---

## 4. Development Rules for AI Assistants

### Critical Rules

1. **NEVER write new encryption functions** - Always use `deterministicEncryptionService` or `encryptionService`
2. **ALWAYS use deterministic encryption for phone numbers** - Database lookups will fail otherwise
3. **Reference existing services before creating new ones** - Check Services Registry first
4. **Follow existing code patterns** - Don't introduce new paradigms without discussion
5. **Phone numbers are ALWAYS encrypted deterministically** - No exceptions

### When to Use Each Service

- **Searchable data** → `deterministicEncryptionService`
- **Private content** → `encryptionService` (random IV)
- **SMS operations** → `twilio.ts`
- **AI moderation** → `openai.ts`
- **Authentication** → `otpService.ts`
- **Message approvals** → `approvalService.ts`
- **Emergency measures** → `messageRatioEmergencySwitch.ts`

### Before Writing New Code

1. Check if a service already exists for this functionality
2. Review the encryption table to determine correct encryption type
3. **Open `shared/schema.ts` and verify exact field names** for the table you're working with
4. Follow existing patterns in similar code
5. Ensure phone numbers use deterministic encryption
6. **Use TypeScript schema field names (camelCase), NEVER database column names (snake_case)**
7. Test database lookups work correctly

---

## 5. Data Models & Database

### Core Tables

#### user_profiles
- **Primary Key**: id
- **Encrypted Fields**: phoneNumber (deterministic)
- **Relationships**: Links to lawyers via attorneyId

#### relationships
- **Primary Key**: id
- **Encrypted Fields**: parentAPhone, parentBPhone (deterministic)
- **Key Field**: proxy_number (routes messages)
- **Mode**: is_talkback_mode (bypass moderation)

#### messages
- **Primary Key**: id
- **Encrypted Fields**: original_message, processed_message (random IV)
- **Foreign Key**: relationship_id
- **Status Tracking**: status, error_code, error_message

#### user_children
- **Primary Key**: id
- **Encrypted Fields**: parentPhone (deterministic), childName (random IV), childNickname (random IV)
- **Purpose**: Provides context for AI moderation

#### user_blocked_topics
- **Primary Key**: id
- **Encrypted Fields**: parentPhone (deterministic), topicName (random IV), topicDescription (random IV)
- **Purpose**: User-defined content filtering

#### pending_approvals
- **Primary Key**: id
- **Encrypted Fields**: fromPhone, toPhone (deterministic), originalMessage, suggestedRewrite (random IV)
- **Workflow**: Handles message approval process

### Migration Patterns

```typescript
// Creating new encrypted field
await db.schema.alterTable('table_name').addColumn('new_field', 'text');

// ALWAYS specify encryption type in migration documentation
// Deterministic for searchable, Random IV for private
```

---

## 6. Testing & Quality Assurance

### Test Categories

1. **API endpoint accessibility** - Ensure routes are properly configured
2. **Safety mechanisms** - Verify emergency switches and rate limiting
3. **Component integration** - Test service interactions
4. **Data integrity** - Validate encryption/decryption cycles

### Test Scripts Location
- **Directory**: `test-scripts/`
- **Usage**: Run with `npm test` or individual scripts

---

## 7. Production Safety

### Pre-Deployment Checklist

1. **Environment Variables**: All secrets properly set
2. **OTP_DEV_MODE**: Must be `0` in production
3. **TWILIO_PHONE_NUMBER**: Must not contain dev numbers (614)
4. **Encryption Keys**: Properly configured and secure
5. **Database**: SSL connections enabled
6. **Deployment Safety**: Service performs automatic checks

### Known Dangerous Patterns

- OTP_DEV_MODE=1 in production
- Test phone numbers (614 area code) in TWILIO_PHONE_NUMBER
- Missing encryption keys
- Disabled security headers

---

## 8. Architecture Overview

### Frontend
- **Framework**: React with TypeScript
- **Build Tool**: Vite
- **UI Library**: shadcn/ui with Radix UI
- **Styling**: Tailwind CSS
- **State**: TanStack Query
- **Routing**: Wouter

### Backend
- **Runtime**: Node.js with Express
- **Database**: PostgreSQL with Drizzle ORM
- **Security**: AES-256-CBC encryption, Helmet.js
- **SMS**: Twilio integration
- **AI**: OpenAI GPT-4o

### Key Directories
- `server/services/` - Core business logic services
- `server/routes/` - API route handlers
- `client/src/pages/` - React page components
- `migrations/` - Database schema changes
- `shared/` - Code shared between client/server

---

## Summary

This document is the **single source of truth** for SayWell development. When in doubt:

1. Check the Services Registry - don't reinvent the wheel
2. Verify encryption type in the Field Encryption Table
3. Follow established Code Patterns
4. Never bypass security measures
5. Always test with production safety in mind

**For AI Assistants**: Reference this document with "follow DEVELOPMENT_GOVERNANCE.md" to ensure consistent, secure, and maintainable code.
