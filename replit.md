# SayWell - Co-Parent Communication Platform

## Overview
SayWell is a communication platform designed to facilitate respectful messaging between co-parents using AI-powered content moderation. It acts as an SMS proxy, filtering messages through OpenAI's moderation system to ensure constructive communication focused on children's needs. The platform aims to provide a secure and reliable environment for sensitive family communications with full administrative control and robust data privacy measures.

## User Preferences
Preferred communication style: Simple, everyday language.
Message display: Compact, spreadsheet-like layout prioritizing information density over visual appeal.
Development approach: Focus on root causes rather than complex workarounds - TalkBack mode should only respond to legitimate Twilio webhooks with proper signatures, not development/test requests.
Testing policy: Never send test messages to any phone number other than +14708278275 or clearly fake numbers that don't exist.
Quality requirements: Be systematic and comprehensive - when fixing encryption issues, search for ALL instances rather than making piecemeal changes. Use LSP diagnostics proactively to catch compilation errors before they break functionality.

## System Architecture
The application follows a unified Node.js/Express architecture, with a focus on security, privacy, and maintainability.

### Backend Architecture
- **Express.js Server**: Unified Node.js backend handling all SMS webhooks, AI moderation, and API endpoints.
- **Database**: PostgreSQL with Drizzle ORM (TypeScript) for type-safe database operations.
- **SMS Integration**: Twilio service for SMS proxy functionality with webhook validation.
- **AI Moderation**: OpenAI GPT-4o service for message content analysis, utilizing user context, conversation history, user-specific blocked topics, and consolidated relationship configuration. Provides three outcomes (pass, block, rewrite) and a secure approval workflow for rewritten messages.
- **Emergency Stop System**: MessageRatioEmergencySwitch monitors outbound to inbound message ratios, automatically triggering an emergency stop to prevent SMS loops. Features automatic tracking, auto-reset, manual admin controls, and logging.
- **Security**: Node.js encryption service (AES-256-CBC) for sensitive data (PII) with unified "enc:" prefix for consistent encryption handling. Enhanced authentication with secure sessions, timing-safe password comparison, 4-hour auto-logout, Helmet.js security headers, HSTS, CSP, and audit logging. Unified OTP service for consistent authentication across systems. Production session configuration optimized for Replit deployments with `secure: false` and `sameSite: 'lax'` to ensure proper cookie handling with edge TLS termination. Admin panel and legal partner portal both include two-factor authentication with OTP verification and dev mode bypass.
- **Data Flow**: Incoming SMS via Twilio webhook undergoes validation, emergency ratio tracking, and AI moderation. Outbound messages pass through emergency stop validation. All messages and actions are logged, with blocked messages stored separately.
- **Core Features**: SMS-based relationship creation, automated welcome sequence, error handling for unconfigured numbers, phone number normalization, "Z" text command for rewrite approval, notifications for blocked messages, and Twilio opt-out command filtering.

### Frontend Architecture
- **Framework**: React with TypeScript.
- **Build Tool**: Vite.
- **UI Library**: shadcn/ui components with Radix UI primitives.
- **Styling**: Tailwind CSS.
- **State Management**: TanStack Query for server state.
- **Routing**: Wouter for client-side routing.
- **Admin Interface**: Modern, mobile-responsive React-based admin panel at `/adminsw` for dashboard statistics, TalkBack mode configuration, relationship management, emergency switch monitoring/control, and comprehensive settings. Features real-time updates, confirmation dialogs, and toast notifications.
- **PDF Export**: Client-side jsPDF + html2canvas solution for compact, spreadsheet-style PDF exports with multi-page support.

### System Design Choices
- **Data Privacy**: Sensitive data encrypted at rest. Separate database tables for encrypted conversations and anonymized moderation logs. SHA-256 hashing for analysis data. Automatic message body redaction from Twilio's systems. Unified encryption in storage layer ensures all messages (including TalkBack responses) are consistently encrypted.
- **Scalability**: Designed for multiple deployment scenarios.
- **Legal Compliance**: `blocked_messages` table with no linkage to sender identity or timestamp.
- **TalkBack Mode**: Option for AI-powered responses for one parent in a relationship.
- **Unified Moderation Logic**: Webhook and UI simulator use identical moderation system and OpenAI prompts.
- **Multiple Relationship Handling**: Advanced algorithm selects the most appropriate relationship based on incoming phone context, supporting mixed encryption, and allowing multiple active relationships per phone number when using different proxy numbers (one relationship per phone number per proxy number).
- **Deterministic Encryption**: Implementation for reliable database lookups with encrypted phone numbers ("det:" prefix).
- **Unified Message Search**: Consolidated MessageSearchService provides single entry point for all message searches (admin/user/legal) with consistent decryption, role-based authorization, and encrypted results handling.
- **Deployment Safety System**: Automated SMS alerts for dangerous configurations in production environments.
- **Centralized Phone Number System**: All outbound messages consistently use a single `TWILIO_PHONE_NUMBER` secret.

## External Dependencies

### Core Services
- **Twilio**: SMS proxy and messaging infrastructure.
- **OpenAI**: GPT-4o for content moderation.
- **PostgreSQL**: Primary database storage.

### Development Tools
- **Drizzle Kit**: Database migrations and schema management.
- **TypeScript**: Type safety across the application.
- **ESBuild**: Fast JavaScript bundling.

### UI Components
- **Radix UI**: Accessible component primitives.
- **Lucide React**: Icon library.
- **Date-fns**: Date manipulation utilities.