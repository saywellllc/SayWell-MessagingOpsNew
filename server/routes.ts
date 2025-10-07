import type { Express } from "express";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";

// Extend express-session to include custom properties
declare module 'express-session' {
  interface SessionData {
    authenticated?: boolean;
    username?: string;
    loginTime?: string;
    ipAddress?: string;
    userAuthenticated?: boolean;
    userPhoneNumber?: string;
    legalAuthenticated?: boolean;
    lawyerId?: number;
    lawyerPhone?: string;
    csrfToken?: string;
    pendingAdminAuth?: any; // Added to store pending admin authentication details
  }
}
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { db } from "./db";
import { isNull } from "drizzle-orm";
// Anonymization functions moved to encryption service
import { Pool } from 'pg';

// Import new Node.js services
import { twilioService } from './services/twilio';
import openaiService from './services/openai';
import { encryptionService } from './services/encryption';
import { deterministicEncryptionService } from './services/deterministicEncryption';
import { blockedTopicsService } from './services/blockedTopics';
import { secureApprovalService } from './services/approvalService';
import { welcomeMessageService } from './services/welcomeMessage';
import { phoneFormatToStore } from '@shared/phoneUtils';
import { phoneFormatToDisplay } from '@shared/phoneUtils';
import { otpService } from './services/otpService';
import { MessageSearchService } from './services/messageSearch';
import { randomBytes } from 'crypto';
import { messageRatioEmergencySwitch } from './services/messageRatioEmergencySwitch';
import { handleSMSWebhook } from './webhooks/sms';
import { handleStatusCallback } from './webhooks/status';
import { userProfiles, relationships } from '@shared/schema';
import { DebugLogger, debugMiddleware } from './utils/debugLogger';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

// Global variable to store runtime logging level (overrides process.env)
let runtimeMessageLoggingLevel: string | null = null;

// HTML generation function for message transcripts  
function generateHTMLTranscript(
  messages: any[], 
  searchQuery: string | null, 
  phone: string, 
  dateRange: any, 
  fullTranscriptMessages: any[] | null = null,
  selectedMessageIds: number[] = []
): string {
  // Create simple HTML that will be converted to PDF on the frontend
  const formatDate = (date: string) => new Date(date).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'short', 
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });

  const highlightedMessages = messages.filter(msg => msg.highlighted);
  const messagesToShow = searchQuery ? highlightedMessages : messages;

  let html = `
<!DOCTYPE html>
<html>
<head>
  <title>Message Transcript</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 10px; font-size: 12px; }
    .header { border-bottom: 1px solid #333; padding-bottom: 8px; margin-bottom: 15px; }
    .header h1 { margin: 0 0 8px 0; font-size: 16px; }
    .header p { margin: 2px 0; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background-color: #f0f0f0; padding: 4px 6px; border: 1px solid #ccc; font-weight: bold; font-size: 10px; }
    td { padding: 3px 6px; border: 1px solid #ddd; vertical-align: top; }
    .timestamp { white-space: nowrap; width: 80px; }
    .direction { width: 50px; text-align: center; font-weight: bold; }
    .direction.outgoing { color: #2196F3; }
    .direction.incoming { color: #4CAF50; }
    .message-content { word-wrap: break-word; max-width: 300px; }
    .highlighted { background-color: #fff5f0; }
    .selected { background-color: #ffe6d9; font-weight: bold; }
  </style>
</head>
<body>
  <div class="header">
    <h1>Message Transcript</h1>
    <p><strong>Phone:</strong> ${phone} | <strong>Range:</strong> ${formatDate(dateRange.startDate)} - ${formatDate(dateRange.endDate)}</p>
    ${searchQuery ? `<p><strong>Search:</strong> "${searchQuery}"</p>` : ''}
    <p><strong>Messages:</strong> ${messagesToShow.length} ${fullTranscriptMessages ? `| <strong>Full Transcript:</strong> ${fullTranscriptMessages.length}` : ''} | <strong>Generated:</strong> ${new Date().toLocaleString()}</p>
  </div>

  <table>
    <thead>
      <tr>
        <th class="timestamp">Time</th>
        <th class="direction">Direction</th>
        <th class="message-content">Message</th>
      </tr>
    </thead>
    <tbody>
`;

  messagesToShow.forEach(msg => {
    // Use the actual phone numbers from the message record (fromPhone/toPhone from messages table)
    const isOutgoing = msg.fromPhone === phone;
    const rowClasses = [];
    if (msg.highlighted) rowClasses.push('highlighted');

    const directionClass = isOutgoing ? 'outgoing' : 'incoming';
    const directionText = isOutgoing ? 'Sent' : 'Received';

    html += `
      <tr class="${rowClasses.join(' ')}">
        <td class="timestamp">${formatDate(msg.timestampEastern)}</td>
        <td class="direction ${directionClass}">${directionText}</td>
        <td class="message-content">${msg.finalMessage}</td>
      </tr>
`;
  });

  html += `
    </tbody>
  </table>
`;

  // Add full transcript section if requested
  if (fullTranscriptMessages && fullTranscriptMessages.length > 0) {
    html += `
  <div style="margin-top: 20px; padding-top: 15px; border-top: 1px solid #ccc;">
    <h2 style="margin: 0 0 10px 0; font-size: 14px;">Full Transcript for Relevant Days</h2>
    <p style="font-style: italic; color: #666; margin-bottom: 10px; font-size: 10px;">
      Complete message history. Selected messages are shown in bold.
    </p>
  </div>

  <table>
    <thead>
      <tr>
        <th class="timestamp">Time</th>
        <th class="direction">Direction</th>
        <th class="message-content">Message</th>
      </tr>
    </thead>
    <tbody>
`;

    fullTranscriptMessages.forEach(msg => {
      // Use the actual phone numbers from the message record (fromPhone/toPhone from messages table)
      const isOutgoing = msg.fromPhone === phone;
      const isSelected = selectedMessageIds.includes(msg.id);
      const rowClasses = [];

      if (isSelected) rowClasses.push('selected');

      const directionClass = isOutgoing ? 'outgoing' : 'incoming';
      const directionText = isOutgoing ? 'Sent' : 'Received';

      html += `
      <tr class="${rowClasses.join(' ')}">
        <td class="timestamp">${formatDate(msg.timestampEastern)}</td>
        <td class="direction ${directionClass}">${directionText}</td>
        <td class="message-content">${msg.finalMessage}</td>
      </tr>
`;
    });

    html += `
    </tbody>
  </table>
`;
  }

  html += `
</body>
</html>`;

  return html;
}

// Simple PDF generation function
async function generatePDFContentAsHTML(html: string): Promise<string> {
  try {
    console.log('📄 Returning HTML content for frontend PDF generation...');
    console.log('✅ HTML content prepared successfully');
    return html;
  } catch (error) {
    console.error('❌ HTML content preparation failed:', error);
    throw error;
  }
}

// Database connection (disabled temporarily until schema is aligned)
// const db = new Pool({
//   connectionString: process.env.DATABASE_URL,
//   ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false }
// });

// Enhanced message moderation with OpenAI and consolidated relationship context
// Shared moderation function used by both routes and webhooks
export async function moderateMessage(message: string, senderPhone: string, relationshipId?: number, providedUserContext?: any) {
  try {
    let userContext;

    if (relationshipId) {
      // Use consolidated relationship context (both parents' configurations)
      userContext = await blockedTopicsService.getRelationshipContext(relationshipId);
      console.log(`🔄 Using consolidated relationship context for relationship ${relationshipId}: ${userContext.blockedTopics.length} topics, ${userContext.children.length} children`);
    } else {
      // Fallback to individual user context (legacy behavior)
      userContext = await blockedTopicsService.getUserContext(senderPhone);
      console.log(`👤 Using individual user context for ${senderPhone}: ${userContext.blockedTopics.length} topics, ${userContext.children.length} children`);
    }

    // If userContext was provided by webhook, use it directly (it's already properly formatted)
    // Otherwise build it from the fetched data
    const userContextForOpenAI: any = providedUserContext
      ? providedUserContext
      : {
          blockedTopics: userContext.blockedTopics,
          children: userContext.children.map(child => 
            child.childAge !== undefined 
              ? { name: child.childName, age: child.childAge }
              : undefined
          ).filter(Boolean)
        };

    // Get conversation history for context (empty for simulator)
    const conversationHistory: any[] = []; // Simulator doesn't have persistent conversation history

    const moderationResult = await openaiService.moderateMessage(
      message, 
      senderPhone || '+15551234567',
      userContextForOpenAI, // Now preserves senderModerationSettings and combinedModerationSettings if provided
      conversationHistory
    );

    // Anonymized logging handled by storage layer

    return moderationResult;
  } catch (error) {
    console.error('❌ Advanced moderation failed, using fallback:', error);

    // Fallback to simple moderation
    return simpleModeration(message);
  }
}

// Simple fallback moderation
function simpleModeration(message: string) {
  const lowerMessage = message.toLowerCase();

  // Check for inappropriate content Elliott look at this
  const blockedWords = ['hate', 'stupid', 'idiot', 'shut up'];
  for (const word of blockedWords) {
    if (lowerMessage.includes(word)) {
      return {
        action: 'block' as const,
        reason: 'Message contains inappropriate language',
        confidence: 'high',
        originalMessage: message,
        finalMessage: null
      };
    }
  }

  // Check for overly emotional language to rewrite
  const emotionalWords = ['angry', 'furious', 'terrible', 'awful'];
  for (const word of emotionalWords) {
    if (lowerMessage.includes(word)) {
      const rewrittenMessage = message.replace(new RegExp(word, 'gi'), 'concerned');
      return {
        action: 'rewrite' as const,
        reason: 'Message contains emotional language',
        confidence: 'medium',
        originalMessage: message,
        finalMessage: rewrittenMessage,
        suggestedRewrite: rewrittenMessage
      };
    }
  }

  // Default: pass the message through
  return {
    action: 'pass' as const,
    reason: 'Message approved',
    confidence: 'high',
    originalMessage: message,
    finalMessage: message
  };
}

async function sendSMS(toNumber: string, message: string, fromNumber?: string) {
  const timestamp = new Date().toISOString();

  console.log(`   🚀 OUTBOUND SMS INITIATED`);
  console.log(`   Time: ${timestamp}`);
  console.log(`   From: ${fromNumber || 'Twilio Number'}`);
  console.log(`   To: ${toNumber}`);
  console.log(`   Message: "${message}"`);

  try {
    // Use the new Twilio service
    const result = await twilioService.sendSMS(toNumber, message);

    if (result.success) {
      console.log(`   ✅ SMS SENT SUCCESSFULLY`);
      console.log(`   🆔 Message SID: ${result.sid}`);
      return { success: true, sid: result.sid };
    } else {
      console.log(`   ❌ SMS SEND FAILED: ${result.error}`);
      return { success: false, error: result.error };
    }

  } catch (error: any) {
    console.error(`   ❌ SMS DELIVERY FAILED`);
    console.error(`   🚨 Error: ${error.message}`);
    return { success: false, error: error.message };
  }
}

// Simple CSRF token generation and validation
function generateCSRFToken(): string {
  return randomBytes(32).toString('hex');
}

function validateCSRFToken(sessionToken: string | undefined, requestToken: string | undefined): boolean {
  if (!sessionToken || !requestToken) return false;
  return encryptionService.safeCompare(sessionToken, requestToken);
}

export async function registerRoutes(app: Express): Promise<Server> {
  console.log('🚀 Starting route registration...');
  console.log('NODE_ENV:', process.env.NODE_ENV);
  console.log('app.get("env"):', app.get("env"));

  // Initialize unified MessageSearchService
  const messageSearchService = new MessageSearchService(storage);

  // Early test route for debugging
  app.get('/api/test', (req, res) => {
    console.log('🧪 Test API route hit');
    res.json({ message: 'Basic API route works', timestamp: new Date().toISOString() });
  });

  app.get('/health', (req, res) => {
    console.log('❤️ Health check hit');
    res.json({ status: 'ok', message: 'Server is running' });
  });

  // Dev mode status endpoint (no authentication required for login screen)
  app.get('/api/dev-mode-status', (req, res) => {
    const devMode = process.env.OTP_DEV_MODE === '1';
    res.json({ devMode });
  });

  // Media proxy endpoint to serve Twilio media with authentication
  app.get('/api/media/:mediaId', async (req, res) => {
    try {
      const { mediaId } = req.params;

      // The mediaId is actually the full media URL encoded - let's decode it
      const twilioMediaUrl = decodeURIComponent(mediaId);

      console.log(`📸 Media proxy request for: ${twilioMediaUrl}`);

      // Download media from Twilio with authentication
      const mediaResult = await twilioService.downloadMedia(twilioMediaUrl);

      if (!mediaResult.success) {
        console.error(`❌ Failed to download media: ${mediaResult.error}`);
        return res.status(404).json({ error: 'Media not found' });
      }

      // Set appropriate headers and stream the media
      res.set({
        'Content-Type': mediaResult.contentType,
        'Content-Length': mediaResult.data!.length,
        'Cache-Control': 'public, max-age=3600' // Cache for 1 hour
      });

      console.log(`✅ Served media: ${mediaResult.contentType}, ${mediaResult.data!.length} bytes`);
      res.send(mediaResult.data);
    } catch (error) {
      console.error('Error serving media:', error);
      res.status(500).json({ error: 'Failed to load media' });
    }
  });

  // Trust proxy for secure cookies behind load balancer/reverse proxy  
  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  // Set up PostgreSQL session store for production to prevent memory leaks
  const PgSession = connectPgSimple(session);
  const sessionStore = process.env.NODE_ENV === 'production' ? 
    new PgSession({
      pool: new Pool({
        connectionString: process.env.DATABASE_URL,
      }),
      tableName: 'session', // Table name for sessions
      createTableIfMissing: true // Automatically create session table
    }) : 
    undefined; // Use MemoryStore in development

  app.use(session({
    store: sessionStore, // Use PostgreSQL store in production to prevent memory leaks
    secret: process.env.SESSION_SECRET!,
    resave: false,
    saveUninitialized: true, // Create session even if not modified
    name: 'saywell.sid', // Change default session name
    cookie: {
      // SECURITY: Enable secure cookies in production behind TLS termination
      secure: process.env.NODE_ENV === 'production',
      httpOnly: true, // SECURITY: Prevent XSS access to session cookies
      maxAge: 4 * 60 * 60 * 1000, // 4 hours instead of 24
      sameSite: process.env.NODE_ENV === 'production' ? 'lax' : 'none', // More restrictive in production
      domain: undefined // Let browser determine domain
    }
  }));


  // Enhanced authentication routes with security measures
  app.post('/api/auth/send-admin-otp', async (req: any, res: any) => {
    const { username, password, phoneNumber, recaptchaToken } = req.body;
    const ADMIN_USERNAME = process.env.ADMIN_USER;
    const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

    // Security check: ensure admin credentials are configured
    if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
      console.error('❌ Admin credentials not configured in environment variables');
      return res.status(500).json({ success: false, message: 'Server configuration error' });
    }

    // Rate limiting check (simple in-memory for MVP)
    const clientIP = req.ip || req.connection.remoteAddress;

    // Validate reCAPTCHA in production (required when configured)
    const devBypassAllowed = process.env.OTP_DEV_MODE === '1' && process.env.NODE_ENV !== 'production';
    const isProduction = process.env.NODE_ENV === 'production';

    // Security: Log warning if dev mode is attempted in production  
    if (process.env.OTP_DEV_MODE === '1' && isProduction) {
      console.log(`🚨 SECURITY WARNING: OTP_DEV_MODE is enabled in production from ${clientIP} - this is unsafe and will be ignored!`);
    }

    // Security: Fail closed in production - require reCAPTCHA configuration
    if (isProduction && !process.env.RECAPTCHA_SECRET_KEY) {
      console.error(`❌ SECURITY ERROR: RECAPTCHA_SECRET_KEY not configured in production from ${clientIP}`);
      return res.status(500).json({ success: false, message: 'Security configuration error' });
    }

    if (isProduction && !devBypassAllowed) {
      if (!recaptchaToken) {
        console.log(`⚠️ reCAPTCHA token missing from ${clientIP} in production mode`);
        return res.status(400).json({ success: false, message: 'Security verification required' });
      }

      try {
        const verifyUrl = 'https://www.google.com/recaptcha/api/siteverify';
        const response = await fetch(verifyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `secret=${process.env.RECAPTCHA_SECRET_KEY}&response=${recaptchaToken}&remoteip=${clientIP}`
        });

        const result = await response.json();

        if (!result.success || result.score < 0.5) {
          console.log(`⚠️ reCAPTCHA validation failed from ${clientIP}: score=${result.score}, success=${result.success}, errors=${JSON.stringify(result['error-codes'])}`);
          return res.status(400).json({ success: false, message: 'Security verification failed' });
        }

        // Validate action matches expected value
        if (result.action !== 'admin_login') {
          console.log(`⚠️ reCAPTCHA action mismatch from ${clientIP}: expected=admin_login, got=${result.action}`);
          return res.status(400).json({ success: false, message: 'Security verification failed' });
        }

        // Validate hostname matches expected domains
        const allowedHostnames = (process.env.RECAPTCHA_ALLOWED_HOSTNAMES || '').split(',').map(h => h.trim()).filter(Boolean);
        if (allowedHostnames.length > 0 && result.hostname && !allowedHostnames.includes(result.hostname)) {
          console.log(`⚠️ reCAPTCHA hostname mismatch from ${clientIP}: allowed=${allowedHostnames.join(',')}, got=${result.hostname}`);
          return res.status(400).json({ success: false, message: 'Security verification failed' });
        }

        console.log(`✅ reCAPTCHA validation passed from ${clientIP}: score=${result.score}, action=${result.action}, hostname=${result.hostname}`);
      } catch (error) {
        console.error('❌ reCAPTCHA validation error:', error);
        return res.status(500).json({ success: false, message: 'Security verification error' });
      }
    }

    // First verify credentials
    if (!encryptionService.safeCompare(username || '', ADMIN_USERNAME) || 
        !encryptionService.safeCompare(password || '', ADMIN_PASSWORD)) {
      console.log(`⚠️ Failed admin credential check from ${clientIP} with username: ${username || '[EMPTY]'}`);
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    if (!phoneNumber) {
      return res.status(400).json({ success: false, message: 'Phone number is required' });
    }

    try {
      // Check if we're in dev mode - if so, skip OTP entirely
      console.log(`🔍 Admin login dev mode check: OTP_DEV_MODE=${process.env.OTP_DEV_MODE}, devBypassAllowed=${devBypassAllowed}`);

      if (devBypassAllowed) {
        // In dev mode, complete authentication immediately
        req.session.authenticated = true;
        req.session.username = username;
        req.session.loginTime = new Date().toISOString();
        req.session.ipAddress = clientIP;
        req.session.csrfToken = generateCSRFToken();

        console.log(`🔧 DEV MODE: Admin login successful for user ${username} from ${clientIP} (bypassed OTP)`);
        return res.json({ 
          success: true, 
          authenticated: true, 
          csrfToken: req.session.csrfToken,
          devModeBypass: true 
        });
      }

      // Production mode: Store credentials temporarily and send OTP
      req.session.pendingAdminAuth = {
        username,
        phoneNumber,
        timestamp: Date.now()
      };

      await otpService.sendOTP(phoneNumber);

      console.log(`📱 Admin OTP request for user ${username} (${phoneNumber}) from ${clientIP}`);
      res.json({ success: true, message: 'Verification code sent to your phone' });
    } catch (error: any) {
      console.error('❌ Admin OTP send failed:', error);
      res.status(500).json({ success: false, message: 'Failed to send verification code' });
    }
  });

  app.post('/api/auth/verify-admin-otp', async (req: any, res: any) => {
    const { username, phoneNumber, otpCode } = req.body;
    const clientIP = req.ip || req.connection.remoteAddress;

    // Check if there's a pending admin auth session
    if (!req.session.pendingAdminAuth) {
      return res.status(400).json({ success: false, message: 'No pending authentication. Please start over.' });
    }

    const { username: sessionUsername, phoneNumber: sessionPhone, timestamp } = req.session.pendingAdminAuth;

    // Verify session matches request
    if (username !== sessionUsername || phoneNumber !== sessionPhone) {
      return res.status(400).json({ success: false, message: 'Authentication mismatch. Please start over.' });
    }

    // Check if session is not too old (10 minutes)
    if (Date.now() - timestamp > 10 * 60 * 1000) {
      delete req.session.pendingAdminAuth;
      return res.status(400).json({ success: false, message: 'Authentication session expired. Please start over.' });
    }

    try {
      // Verify OTP
      const isValidOTP = await otpService.verifyOTP(phoneNumber, otpCode);

      if (isValidOTP) {
        // Clear pending auth
        delete req.session.pendingAdminAuth;

        // Set authenticated session
        req.session.authenticated = true;
        req.session.username = username;
        req.session.loginTime = new Date().toISOString();
        req.session.ipAddress = clientIP;
        req.session.csrfToken = generateCSRFToken();

        console.log(`🔐 Admin login successful for user ${username} from ${clientIP} at ${req.session.loginTime}`);
        res.json({ success: true, authenticated: true, csrfToken: req.session.csrfToken });
      } else {
        console.log(`⚠️ Invalid admin OTP from ${clientIP} for user ${username} (${phoneNumber})`);
        res.status(401).json({ success: false, message: 'Invalid verification code' });
      }
    } catch (error: any) {
      console.error('❌ Admin OTP verification failed:', error);
      res.status(500).json({ success: false, message: 'Verification failed' });
    }
  });

  // Legacy login route (kept for fallback, but deprecated)
  app.post('/api/auth/login', (req: any, res: any) => {
    const { username, password } = req.body;
    const ADMIN_USERNAME = process.env.ADMIN_USER;
    const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

    // Security check: ensure admin credentials are configured
    if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
      console.error('❌ Admin credentials not configured in environment variables');
      return res.status(500).json({ success: false, message: 'Server configuration error' });
    }

    // Rate limiting check (simple in-memory for MVP)
    const clientIP = req.ip || req.connection.remoteAddress;

    if (encryptionService.safeCompare(username || '', ADMIN_USERNAME) && 
        encryptionService.safeCompare(password || '', ADMIN_PASSWORD)) {
      req.session.authenticated = true;
      req.session.username = username;
      req.session.loginTime = new Date().toISOString();
      req.session.ipAddress = clientIP;
      req.session.csrfToken = generateCSRFToken(); // Generate CSRF token on login

      console.log(`🔐 Admin login successful for user ${username} from ${clientIP} at ${req.session.loginTime}`);
      res.json({ success: true, authenticated: true, csrfToken: req.session.csrfToken });
    } else {
      console.log(`⚠️ Failed login attempt from ${clientIP} with username: ${username || '[EMPTY]'} and password: ${password ? '[REDACTED]' : '[EMPTY]'}`);
      res.status(401).json({ success: false, message: 'Invalid username or password' });
    }
  });

  app.get('/api/auth/status', (req: any, res: any) => {
    // Reload session from store to ensure we have fresh data
    req.session.reload((err: any) => {
      if (err) {
        console.error('Session reload error:', err);
      }
      res.json({ authenticated: !!req.session.authenticated });
    });
  });

  // CSRF token endpoint
  app.get('/api/auth/csrf-token', (req: any, res: any) => {
    if (!req.session.authenticated) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Generate token if not exists
    if (!req.session.csrfToken) {
      req.session.csrfToken = generateCSRFToken();
    }

    res.json({ csrfToken: req.session.csrfToken });
  });

  app.post('/api/auth/logout', (req: any, res: any) => {
    // CSRF protection for logout
    const csrfToken = req.headers['x-csrf-token'] || req.body.csrfToken;

    if (!validateCSRFToken(req.session.csrfToken, csrfToken)) {
      console.log(`🛡️ CSRF validation failed for logout from ${req.ip}`);
      return res.status(403).json({ success: false, message: 'Invalid CSRF token' });
    }

    console.log(`🔐 CSRF-protected logout successful from ${req.ip}`);
    req.session.destroy((err: any) => {
      if (err) {
        return res.status(500).json({ success: false, message: 'Failed to logout' });
      }
      res.json({ success: true });
    });
  });

  // Enhanced middleware to protect admin routes
  const requireAuth = (req: any, res: any, next: any) => {
    if (!req.session.authenticated) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // Check session age (auto-logout after 4 hours)
    if (req.session.loginTime) {
      const loginTime = new Date(req.session.loginTime);
      const now = new Date();
      const hoursDiff = (now.getTime() - loginTime.getTime()) / (1000 * 60 * 60);

      if (hoursDiff > 4) {
        req.session.destroy((err: any) => {
          console.log('🔐 Session expired after 4 hours');
        });
        return res.status(401).json({ success: false, message: 'Session expired' });
      }
    }

    next();
  };

  // Serve robots.txt to prevent search engine indexing
  app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    res.send('User-agent: *\nDisallow: /\n\n# SayWell - Private admin platform\n# No public indexing allowed');
  });

  // Register all API routes first to prevent Vite catch-all interference

  // Children management endpoints (protected)
  app.get('/api/admin/children/:parentPhone', requireAuth, async (req, res) => {
    try {
      // Normalize phone number to E.164 format for database lookup
      const normalizedPhone = phoneFormatToStore(req.params.parentPhone);
      const children = await storage.getUserChildren(normalizedPhone);
      res.json(children);
    } catch (error) {
      console.error('Error fetching children:', error);
      res.status(500).json({ error: 'Failed to fetch children' });
    }
  });

  app.post('/api/admin/children', requireAuth, async (req, res) => {
    try {
      const { parentPhone, childName, childAge, childNickname } = req.body;

      if (!parentPhone || !childName) {
        return res.status(400).json({ error: 'Parent phone and child name are required' });
      }

      const child = await storage.createUserChild({
        parentPhone,
        childName,
        childAge: childAge ? parseInt(childAge) : undefined,
        childNickname: childNickname ? childNickname.trim() : null,
        isActive: true
      });

      console.log(`👶 Added child: ${childName} (age ${childAge || 'unspecified'}, nickname: ${childNickname || 'none'}) for parent ${parentPhone}`);
      res.json(child);
    } catch (error) {
      console.error('Error creating child:', error);
      res.status(500).json({ error: 'Failed to create child' });
    }
  });

  app.delete('/api/admin/children/:id', requireAuth, async (req, res) => {
    try {
      await storage.deleteUserChild(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting child:', error);
      res.status(500).json({ error: 'Failed to delete child' });
    }
  });

  // Admin moderation settings endpoints
  app.get('/api/admin/moderation-settings/:parentPhone', requireAuth, async (req, res) => {
    try {
      const parentPhone = req.params.parentPhone;
      const settings = await storage.getOrCreateModerationSettings(parentPhone);
      res.json(settings);
    } catch (error) {
      console.error('Error fetching moderation settings:', error);
      res.status(500).json({ error: 'Failed to fetch moderation settings' });
    }
  });

  app.put('/api/admin/moderation-settings/:parentPhone', requireAuth, async (req, res) => {
    try {
      const parentPhone = req.params.parentPhone;
      const { focusChildrenOnly, allowPersonalRelationship, profanitySetting, profanityStrictness, kindnessSetting } = req.body;

      const updated = await storage.updateModerationSettings(parentPhone, {
        focusChildrenOnly: focusChildrenOnly !== undefined ? focusChildrenOnly : undefined,
        allowPersonalRelationship: allowPersonalRelationship !== undefined ? allowPersonalRelationship : undefined,
        profanitySetting: profanitySetting || undefined,
        profanityStrictness: profanityStrictness || undefined,
        kindnessSetting: kindnessSetting || undefined
      });

      console.log(`⚙️ Admin updated moderation settings for ${parentPhone}`);
      res.json({ success: true, settings: updated });
    } catch (error) {
      console.error('Error updating moderation settings:', error);
      res.status(500).json({ error: 'Failed to update moderation settings' });
    }
  });

  // Blocked topics management endpoints  
  app.get('/api/admin/blocked-topics/:parentPhone', requireAuth, async (req, res) => {
    try {
      // Normalize phone number to E.164 format for database lookup
      const normalizedPhone = phoneFormatToStore(req.params.parentPhone);
      const topics = await storage.getUserBlockedTopics(normalizedPhone);
      res.json(topics);
    } catch (error) {
      console.error('Error fetching blocked topics:', error);
      res.status(500).json({ error: 'Failed to fetch blocked topics' });
    }
  });

  app.post('/api/admin/blocked-topics', requireAuth, async (req, res) => {
    try {
      const { parentPhone, topicName, topicDescription, severity } = req.body;

      if (!parentPhone || !topicName) {
        return res.status(400).json({ error: 'Parent phone and topic name are required' });
      }

      const topic = await storage.createUserBlockedTopic({
        parentPhone,
        topicName,
        topicDescription: topicDescription || '',
        severity: severity || 'medium',
        isActive: true
      });

      console.log(`🚫 Added blocked topic: ${topicName} (${severity}) for parent ${parentPhone}`);
      res.json(topic);
    } catch (error) {
      console.error('Error creating blocked topic:', error);
      res.status(500).json({ error: 'Failed to create blocked topic' });
    }
  });

  app.put('/api/admin/blocked-topics/:id', requireAuth, async (req, res) => {
    try {
      const { topicDescription, severity } = req.body;
      await storage.updateUserBlockedTopic(parseInt(req.params.id), {
        topicDescription,
        severity
      });
      res.json({ success: true });
    } catch (error) {
      console.error('Error updating blocked topic:', error);
      res.status(500).json({ error: 'Failed to update blocked topic' });
    }
  });

  app.delete('/api/admin/blocked-topics/:id', requireAuth, async (req, res) => {
    try {
      await storage.deleteUserBlockedTopic(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting blocked topic:', error);
      res.status(500).json({ error: 'Failed to delete blocked topic' });
    }
  });



  // React app will serve login page as index route - no static HTML needed




  // Add API endpoints for admin functionality
  app.use(express.json());

  // Add URL-encoded body parser for Twilio webhooks specifically
  app.use('/api/sms', express.urlencoded({ extended: true }));

  // SMS webhook registration for testing
  console.log('🔧 Registering SMS routes...');

  try {
    app.post('/api/sms/webhook', async (req, res) => {
      console.log('🔥 SMS WEBHOOK ROUTE HIT!');
      console.log('Body:', req.body);
      console.log('Headers:', req.headers);

      // Call the actual webhook handler
      await handleSMSWebhook(req, res);
    });

    app.get('/api/sms/test', (req, res) => {
      res.json({ message: 'SMS routes working', timestamp: new Date().toISOString() });
    });

    // Additional test endpoint to debug external routing
    app.post('/api/sms/test-webhook', (req, res) => {
      console.log('🔗 Test webhook endpoint hit from external URL');
      console.log('Headers:', req.headers);
      console.log('Body:', req.body);
      res.json({ 
        message: 'External webhook test successful', 
        timestamp: new Date().toISOString(),
        headers: req.headers,
        body: req.body
      });
    });

    // Ultra-simple webhook test - just for Twilio configuration testing
    app.post('/api/sms/simple', (req, res) => {
      // Set headers first, before any console output
      res.set('Content-Type', 'text/xml');

      console.log('\n=== ULTRA SIMPLE WEBHOOK TEST ===');
      console.log('Time:', new Date().toISOString());
      console.log('From Twilio Signature:', !!req.headers['x-twilio-signature']);
      console.log('Body From:', req.body.From);
      console.log('Body To:', req.body.To);
      console.log('Body Message:', req.body.Body);
      console.log('===================================\n');

      // Return proper TwiML XML response (no extra whitespace)
      res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    });

    // Ultra-minimal test - no console output at all
    app.post('/api/sms/minimal', (req, res) => {
      res.set('Content-Type', 'text/xml');
      res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    });

    app.post('/api/sms/status', handleStatusCallback);

    console.log('✅ SMS routes registered successfully');
  } catch (error) {
    console.error('❌ Error registering SMS routes:', error);
  }

  // Admin relationships endpoints
  app.get('/api/admin/relationships/list', requireAuth, debugMiddleware('Admin Relationships List'), async (req, res) => {
    try {
      DebugLogger.startOperation('getActiveRelationships', { 
        endpoint: '/api/admin/relationships/list',
        sessionId: req.sessionID 
      });

      const relationships = await storage.getActiveRelationships();

      const formattedRelationships = await Promise.all(relationships.map(async (rel: any) => {
        // Decrypt phone numbers for display
        let parentAPhone = rel.parentAPhone;
        let parentBPhone = rel.parentBPhone;

        // Safely decrypt phone numbers if they appear to be encrypted with deterministic encryption
        if (parentAPhone && (parentAPhone.startsWith('det:') || parentAPhone.startsWith('enc:'))) {
          try {
            parentAPhone = deterministicEncryptionService.decryptDeterministic(parentAPhone);
          } catch (error) {
            console.warn(`❌ Could not decrypt parent A phone for relationship ${rel.id}:`, (error as Error).message);
            // Leave as encrypted value with warning prefix
            parentAPhone = `[DECRYPT_ERROR] ${parentAPhone.substring(0, 20)}...`;
          }
        }

        if (parentBPhone && parentBPhone !== "TALKBACK" && (parentBPhone.startsWith('det:') || parentBPhone.startsWith('enc:'))) {
          try {
            parentBPhone = deterministicEncryptionService.decryptDeterministic(parentBPhone);
          } catch (error) {
            console.warn(`❌ Could not decrypt parent B phone for relationship ${rel.id}:`, (error as Error).message);
            // Leave as encrypted value with warning prefix
            parentBPhone = `[DECRYPT_ERROR] ${parentBPhone.substring(0, 20)}...`;
          }
        }

        // Calculate message statistics for last 30 days
        const messageStats = await storage.getRelationshipMessageStats(rel.id);

        return {
          id: rel.id,
          twilio_number: rel.proxyNumber,
          parent_a_phone: parentAPhone,
          parent_b_phone: parentBPhone,
          parent_b_talkback_mode: rel.isTalkBackMode || false,
          status: rel.endedAt ? 'Ended' : 'Active',
          created_at: rel.createdAt,
          ended_at: rel.endedAt,
          notes: rel.notes || null,
          messageStats: messageStats
        };
      }));

      console.log(`📋 Admin panel: Retrieved ${formattedRelationships.length} relationships from storage`);

      DebugLogger.endOperation('getActiveRelationships', true, { 
        count: formattedRelationships.length 
      });

      res.json({ relationships: formattedRelationships });
    } catch (error) {
      DebugLogger.error('Failed to get relationships', error, { 
        endpoint: '/api/admin/relationships/list',
        sessionId: req.sessionID 
      });
      DebugLogger.endOperation('getActiveRelationships', false);

      console.error('❌ Error fetching relationships:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Toggle TalkBack mode
  app.post('/api/admin/relationship/:id/talkback', requireAuth, async (req, res) => {
    try {
      const relationshipId = parseInt(req.params.id);
      const { enabled } = req.body;

      const relationship = await storage.getRelationship(relationshipId);
      if (!relationship) {
        return res.status(404).json({ error: 'Relationship not found' });
      }

      await storage.updateRelationship(relationshipId, { isTalkBackMode: enabled });

      console.log(`🤖 TalkBack mode ${enabled ? 'enabled' : 'disabled'} for relationship ${relationshipId}`);
      res.json({ 
        message: 'TalkBack mode updated successfully',
        relationship_id: relationshipId,
        enabled 
      });
    } catch (error) {
      console.error('❌ Error updating TalkBack mode:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // End relationship (soft delete)
  app.delete('/api/admin/relationship/:id', requireAuth, async (req, res) => {
    try {
      const relationshipId = parseInt(req.params.id);

      const relationship = await storage.getRelationship(relationshipId);
      if (!relationship) {
        return res.status(404).json({ error: 'Relationship not found' });
      }

      await storage.endRelationship(relationshipId);

      console.log(`🔚 Relationship ${relationshipId} ended successfully (history preserved)`);
      res.json({ 
        message: 'Relationship ended successfully',
        relationship_id: relationshipId,
        ended_at: new Date()
      });
    } catch (error) {
      console.error('❌ Error ending relationship:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // This stats endpoint is duplicate with the one below, removing this one

  app.post('/api/admin/relationships/simple', requireAuth, async (req, res) => {
    try {
      const { parent_a_phone, parent_b_phone, proxy_number, notes, enable_talkback } = req.body;

      if (!parent_a_phone || (!parent_b_phone && !enable_talkback)) {
        return res.status(400).json({ error: "Parent A phone number is required, and either Parent B phone or TalkBack mode must be selected" });
      }

      // Use standardized phone formatting service for consistency
      const normalizedParentA = phoneFormatToStore(parent_a_phone);
      const normalizedParentB = enable_talkback ? null : phoneFormatToStore(parent_b_phone);

      // Basic phone validation for normalized numbers
      const phoneRegex = /^\+1\d{10}$/;
      if (!phoneRegex.test(normalizedParentA)) {
        return res.status(400).json({ error: "Invalid Parent A phone number format. Expected 10-digit US number." });
      }

      // Validate Parent B phone only if TalkBack is not enabled
      if (!enable_talkback && normalizedParentB && !phoneRegex.test(normalizedParentB)) {
        return res.status(400).json({ error: "Invalid Parent B phone number format. Expected 10-digit US number." });
      }

      // Validate proxy number if provided
      const selectedProxyNumber = proxy_number || process.env.TWILIO_PHONE_NUMBER!;

      // Create relationship using storage interface - pass unencrypted phone numbers
      // The storage layer will handle deterministic encryption
      const relationship = await storage.createRelationship({
        parentAPhone: normalizedParentA,
        parentBPhone: enable_talkback ? "TALKBACK" : normalizedParentB!,
        proxyNumber: selectedProxyNumber,
        isTalkBackMode: enable_talkback || false,
        notes: notes || null
      });

      const relationshipId = relationship.id;
      const twilioProxyNumber = selectedProxyNumber; // Renamed for clarity

      // Pass the TalkBack mode to welcome message service
      await welcomeMessageService.sendWelcomeMessages(
        normalizedParentA,
        enable_talkback ? "TALKBACK" : normalizedParentB!,
        relationshipId,
        twilioProxyNumber,
        enable_talkback || false
      );
      console.log(`📩 Welcome messages sent successfully for relationship ${relationshipId}`);

      res.json({
        message: "Relationship created successfully",
        relationship_id: relationshipId,
        parent_a_phone: normalizedParentA,
        parent_b_phone: enable_talkback ? "TALKBACK" : normalizedParentB,
        talkback_mode: enable_talkback || false
      });

    } catch (error) {
      console.error('Error creating relationship:', error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Debug endpoint to test welcome messages
  app.post('/api/debug/welcome-messages', async (req, res) => {
    try {
      const { parent_a_phone, parent_b_phone, relationship_id, proxy_number } = req.body;
      console.log(`🧪 DEBUG: Testing welcome messages for ${parent_a_phone} -> ${parent_b_phone || 'TALKBACK'}`);

      const selectedProxyNumber = proxy_number || process.env.TWILIO_PHONE_NUMBER!;
      await welcomeMessageService.sendWelcomeMessages(parent_a_phone, parent_b_phone || 'TALKBACK', relationship_id || 999, selectedProxyNumber, false); // Defaulting isTalkBackMode to false for debug

      res.json({ success: true, message: 'Welcome messages sent successfully' });
    } catch (error: any) {
      console.error('❌ DEBUG: Welcome message test failed:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });



  app.get('/api/admin/stats', requireAuth, debugMiddleware('Admin Stats'), async (req, res) => {
    try {
      DebugLogger.startOperation('getAdminStats', { 
        endpoint: '/api/admin/stats',
        sessionId: req.sessionID 
      });

      // Get stats using execute_sql_tool method
      const stats = await storage.getAdminStats();

      DebugLogger.endOperation('getAdminStats', true, { 
        statsReturned: Object.keys(stats).length 
      });

      // Admin stats retrieved successfully
      res.json(stats);
    } catch (error) {
      DebugLogger.error('Primary stats method failed', error, { 
        endpoint: '/api/admin/stats',
        sessionId: req.sessionID 
      });

      console.error('Error getting stats:', error);
      // Try backup method with storage
      try {
        DebugLogger.info('Attempting backup stats method');
        const relationships = await storage.getActiveRelationships();
        const stats = {
          total_users: relationships.length * 2, // Approximate
          active_relationships: relationships.length,
          total_messages: 0,
          blocked_messages: 0
        };

        DebugLogger.endOperation('getAdminStats', true, { 
          method: 'backup',
          statsReturned: Object.keys(stats).length 
        });

        res.json(stats);
      } catch (fallbackError) {
        DebugLogger.error('Backup stats method also failed', fallbackError, { 
          endpoint: '/api/admin/stats',
          sessionId: req.sessionID 
        });
        DebugLogger.endOperation('getAdminStats', false);

        console.error('Fallback stats failed:', fallbackError);
        res.json({
          total_users: 0,
          active_relationships: 0,
          total_messages: 0,
          blocked_messages: 0
        });
      }
    }
  });

  // Emergency Switch Admin Routes
  app.get('/api/admin/emergency-switch/status', requireAuth, async (req, res) => {
    try {
      const status = messageRatioEmergencySwitch.getStatus();

      res.json({
        success: true,
        data: {
          ...status,
          description: 'Message Ratio Emergency Switch monitors outbound:inbound message ratios to prevent SMS loops',
          threshold: '10:1 ratio in 1-minute window',
          autoResetDelay: '5 minutes'
        }
      });
    } catch (error) {
      console.error('Error getting emergency switch status:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get emergency switch status'
      });
    }
  });

  app.post('/api/admin/emergency-switch/reset', requireAuth, async (req, res) => {
    try {
      messageRatioEmergencySwitch.manualReset();

      console.log('🔧 Admin manual reset of MessageRatioEmergencySwitch');

      res.json({
        success: true,
        message: 'Emergency switch manually reset'
      });
    } catch (error) {
      console.error('Error resetting emergency switch:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to reset emergency switch'
      });
    }
  });

  // Get all attorneys for admin assignment dropdown
  app.get('/api/admin/attorneys', requireAuth, debugMiddleware('Admin Attorneys'), async (req, res) => {
    try {
      DebugLogger.startOperation('getAllLawyers', { 
        endpoint: '/api/admin/attorneys',
        sessionId: req.sessionID 
      });

      const attorneys = await storage.getAllLawyers();

      DebugLogger.endOperation('getAllLawyers', true, { 
        count: attorneys.length 
      });

      res.json(attorneys);
    } catch (error) {
      DebugLogger.error('Failed to get attorneys', error, { 
        endpoint: '/api/admin/attorneys',
        sessionId: req.sessionID 
      });
      DebugLogger.endOperation('getAllLawyers', false);

      console.error('Error fetching attorneys:', error);
      res.status(500).json({ error: 'Failed to fetch attorneys' });
    }
  });

  const httpServer = createServer(app);

  // Secure approval endpoints - for legal compliance
  app.get('/approve/:token', async (req, res) => {
    try {
      const { token } = req.params;

      // Get pending approval
      const approval = await storage.getPendingApprovalByToken(token);

      if (!approval) {
        return res.status(404).send(`
          <!DOCTYPE html>
          <html>
          <head><title>SayWell - Invalid Link</title></head>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
            <h1>⚠️ Invalid or Expired Approval Link</h1>
            <p>This approval link is invalid or has already been used.</p>
          </body>
          </html>
        `);
      }

      if (approval.status !== 'pending') {
        return res.status(400).send(`
          <!DOCTYPE html>
          <html>
          <head><title>SayWell - Already Processed</title></head>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
            <h1>ℹ️ Already Processed</h1>
            <p>This approval has already been ${approval.status}.</p>
          </body>
          </html>
        `);
      }

      if (new Date() > approval.expiresAt) {
        return res.status(400).send(`
          <!DOCTYPE html>
          <html>
          <head><title>SayWell - Expired</title></head>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
            <h1>⏰ Link Expired</h1>
            <p>This approval link has expired. Please send a new message.</p>
          </body>
          </html>
        `);
      }

      // Decrypt the messages for display
      const originalMessage = encryptionService.decrypt(approval.originalMessage);
      const suggestedRewrite = encryptionService.decrypt(approval.suggestedRewrite);

      // Show approval interface
      res.send(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>SayWell - Message Approval</title>
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5; }
            .container { background: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
            .message-box { background: #f8f9fa; padding: 15px; border-radius: 6px; margin: 15px 0; border-left: 4px solid #007bff; }
            .suggested-box { background: #e8f5e8; border-left: 4px solid #28a745; }
            .buttons { display: flex; gap: 15px; margin-top: 20px; }
            button { padding: 12px 24px; border: none; border-radius: 6px; font-size: 16px; cursor: pointer; flex: 1; }
            .approve { background: #28a745; color: white; }
            .reject { background: #dc3545; color: white; }
            .approve:hover { background: #218838; }
            .reject:hover { background: #c82333; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>🔐 SayWell - Message Approval</h1>
            <p>Your message was suggested for improvement. Please review and decide:</p>

            <h3>Your Original Message:</h3>
            <div class="message-box">${originalMessage}</div>

            <h3>Suggested Improvement:</h3>
            <div class="message-box suggested-box">${suggestedRewrite}</div>

            <p><strong>Reason:</strong> ${approval.moderationReason}</p>

            <div class="buttons">
              <button class="approve" onclick="processApproval('approve')">
                ✅ Approve & Send This Message
              </button>
              <button class="reject" onclick="processApproval('reject')">
                ❌ Reject & Don't Send
              </button>
            </div>
          </div>

          <script>
            async function processApproval(decision) {
              try {
                const response = await fetch('/api/approve/${token}', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ decision })
                });

                const result = await response.json();

                if (result.success) {
                  document.body.innerHTML = \`
                    <div class="container" style="text-align: center;">
                      <h1>\${decision === 'approve' ? '✅' : '❌'} \${decision === 'approve' ? 'Message Approved' : 'Message Rejected'}</h1>
                      <p>\${result.message}</p>
                    </div>
                  \`;
                } else {
                  alert('Error: ' + result.message);
                }
              } catch (error) {
                alert('Error processing approval: ' + error.message);
              }
            }
          </script>
        </body>
        </html>
      `);

    } catch (error) {
      console.error('❌ Approval page error:', error);
      res.status(500).send('Internal server error');
    }
  });

  app.post('/api/approve/:token', async (req, res) => {
    try {
      const { token } = req.params;
      const { decision } = req.body;

      if (decision !== 'approve' && decision !== 'reject') {
        return res.status(400).json({ success: false, message: 'Invalid decision' });
      }

      // Use secure approval service to process the decision
      const result = await secureApprovalService.processApproval(token, decision);

      res.json(result);

    } catch (error) {
      console.error('❌ Approval processing error:', error);
      res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });


  // Message moderation test endpoint (for SMS simulator)
  app.post('/api/messages/moderate-test', async (req, res) => {
    try {
      const { message, senderPhone, recipientPhone, testMode } = req.body;

      if (!message) {
        return res.status(400).json({ error: 'Message is required' });
      }

      console.log(`🧪 Testing moderation for: "${message}" from ${senderPhone || 'unknown'}`);

      // Find the relationship between sender and recipient to use consolidated context
      let userContextForOpenAI;
      if (senderPhone && recipientPhone) {
        try {
          console.log(`🔍 Looking for relationship: ${senderPhone} <-> ${recipientPhone}`);

          const relationships = await storage.getRelationships();
          console.log(`📊 Found ${relationships.length} total relationships`);

          // Find relationship by decrypting stored phone numbers and comparing with plain text
          let matchedRelationship = null;
          for (const rel of relationships) {
            try {
              const decryptedParentA = deterministicEncryptionService.decryptDeterministic(rel.parentAPhone);
              const decryptedParentB = rel.parentBPhone === "TALKBACK" 
                ? "TALKBACK" 
                : deterministicEncryptionService.decryptDeterministic(rel.parentBPhone);

              console.log(`   Relationship ${rel.id}: ${decryptedParentA} <-> ${decryptedParentB}`);

              if ((decryptedParentA === senderPhone && decryptedParentB === recipientPhone) ||
                  (decryptedParentA === recipientPhone && decryptedParentB === senderPhone)) {
                matchedRelationship = rel;
                break;
              }
            } catch (decryptError) {
              console.warn(`Could not decrypt relationship ${rel.id}:`, (decryptError as Error).message);
            }
          }

          const relationship = matchedRelationship;

          if (relationship) {
            // Use consolidated relationship context (both parents' configurations)
            console.log(`🔄 Found relationship ${relationship.id} between ${senderPhone} and ${recipientPhone}`);
            const context = await blockedTopicsService.getRelationshipContext(relationship.id);
            console.log(`🔄 Test using consolidated relationship context for relationship ${relationship.id}: ${context.blockedTopics.length} topics, ${context.children.length} children`);
            console.log(`📋 Consolidated topics:`, context.blockedTopics.map(t => `${t.topic_title} (${t.severity_level})`));

            userContextForOpenAI = {
              blockedTopics: context.blockedTopics,
              children: context.children.map(child => 
                child.childAge !== undefined 
                  ? { name: child.childName, age: child.childAge }
                  : undefined
              ).filter(Boolean)
            };
          } else {
            // Fallback to individual user context
            const context = await blockedTopicsService.getUserContext(senderPhone);
            console.log(`👤 Test using individual user context for ${senderPhone}: ${context.blockedTopics.length} topics, ${context.children.length} children`);
            userContextForOpenAI = {
              blockedTopics: context.blockedTopics,
              children: context.children.map(child => 
                child.childAge !== undefined 
                  ? { name: child.childName, age: child.childAge }
                  : undefined
              ).filter(Boolean)
            };
          }
        } catch (error) {
          console.error('Error finding relationship for test, using individual context:', error);
          const context = await blockedTopicsService.getUserContext(senderPhone);
          userContextForOpenAI = {
            blockedTopics: context.blockedTopics,
            children: context.children.map(child => 
              child.childAge !== undefined 
                ? { name: child.childName, age: child.childAge }
                : undefined
            ).filter(Boolean)
          };
        }
      } else {
        if (senderPhone) {
          const context = await blockedTopicsService.getUserContext(senderPhone);
          userContextForOpenAI = {
            blockedTopics: context.blockedTopics,
            children: context.children.map(child => 
              child.childAge !== undefined 
                ? { name: child.childName, age: child.childAge }
                : undefined
            ).filter(Boolean)
          };
        } else {
          userContextForOpenAI = {};
        }
      }

      // Get conversation history for context (empty for simulator)
      const conversationHistory: any[] = []; // Simulator doesn't have persistent conversation history

      const moderationResult = await openaiService.moderateMessage(
        message, 
        senderPhone || '+15551234567',
        userContextForOpenAI,
        conversationHistory
      );

      // In test mode, don't log to database
      if (testMode) {
        console.log(`   🔍 Test result: ${moderationResult.action} - ${moderationResult.reason}`);
      }

      res.json({
        action: moderationResult.action,
        reason: moderationResult.reason,
        originalMessage: moderationResult.originalMessage,
        finalMessage: moderationResult.finalMessage,
        confidence: moderationResult.confidence,
        testMode: Boolean(testMode)
      });

    } catch (error) {
      console.error('❌ Moderation test failed:', error);
      res.status(500).json({ 
        error: 'Moderation test failed',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Test endpoint for consolidated relationship context
  app.get('/api/admin/relationship/:id/consolidated-context', requireAuth, async (req, res) => {
    try {
      const relationshipId = parseInt(req.params.id);
      const context = await blockedTopicsService.getRelationshipContext(relationshipId);

      res.json({
        relationshipId,
        blockedTopics: context.blockedTopics.map(t => ({
          id: t.id,
          topicName: t.topic_title,
          description: t.topic_description,
          severity: t.severity_level
        })),
        children: context.children.map(c => ({
          id: c.id,
          name: c.name,
          age: c.age
        })),
        summary: {
          totalBlockedTopics: context.blockedTopics.length,
          totalChildren: context.children.length
        }
      });
    } catch (error) {
      console.error('Error getting consolidated context:', error);
      res.status(500).json({ error: 'Failed to get consolidated context' });
    }
  });

  // General encryption decryption test endpoint
  app.post('/api/test/decrypt-values', requireAuth, async (req, res) => {
    try {
      const { encryptedValues } = req.body;

      if (!encryptedValues || !Array.isArray(encryptedValues)) {
        return res.status(400).json({
          success: false,
          error: 'encryptedValues array is required'
        });
      }

      console.log(`🧪 Testing decryption of ${encryptedValues.length} encrypted values`);

      const results = [];

      // Test each provided encrypted value
      for (let i = 0; i < encryptedValues.length; i++) {
        const encrypted = encryptedValues[i];
        console.log(`🔍 Testing value ${i + 1}: ${encrypted.substring(0, 50)}...`);

        try {
          let decrypted;
          let type;

          if (encrypted.startsWith('det:')) {
            decrypted = deterministicEncryptionService.decryptDeterministic(encrypted);
            type = 'deterministic';
          } else if (encrypted.startsWith('enc:')) {
            decrypted = encryptionService.decrypt(encrypted);
            type = 'random_iv';
          } else {
            throw new Error('Unknown encryption format - must start with det: or enc:');
          }

          results.push({
            index: i + 1,
            encrypted: encrypted,
            decrypted: decrypted,
            type: type,
            status: 'success'
          });

          console.log(`✅ Value ${i + 1} (${type}): "${decrypted}"`);
        } catch (error) {
          results.push({
            index: i + 1,
            encrypted: encrypted,
            error: error instanceof Error ? error.message : 'Unknown error',
            type: encrypted.startsWith('det:') ? 'deterministic' : encrypted.startsWith('enc:') ? 'random_iv' : 'unknown',
            status: 'failed'
          });

          console.log(`❌ Value ${i + 1}: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }

      // Also test encrypting +19999999999 to see what deterministic encryption produces
      try {
        const testEncrypted = deterministicEncryptionService.encryptDeterministic('+19999999999');
        const matchingValues = encryptedValues
          .map((val, idx) => ({ value: val, index: idx + 1 }))
          .filter(item => item.value === testEncrypted)
          .map(item => `Value ${item.index}`)
          .join(', ');

        results.push({
          test: 'encrypt_999',
          result: testEncrypted,
          matches: matchingValues || 'none',
          status: 'success'
        });

        console.log(`🔐 Test encryption of +19999999999: ${testEncrypted}`);
        console.log(`🎯 Matches: ${matchingValues || 'none'}`);
      } catch (error) {
        results.push({
          test: 'encrypt_999',
          error: error instanceof Error ? error.message : 'Unknown error',
          status: 'failed'
        });
      }

      res.json({
        success: true,
        results: results,
        summary: {
          total: encryptedValues.length,
          successful: results.filter(r => r.status === 'success' && r.decrypted).length,
          failed: results.filter(r => r.status === 'failed').length
        }
      });

    } catch (error) {
      console.error('❌ Decryption test endpoint error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Message search endpoints for legal interface
  app.get('/api/admin/message-search/phones', requireAuth, async (req, res) => {
    try {
      const phoneNumbers = await storage.getAllPhoneNumbers();
      res.json(phoneNumbers);
    } catch (error) {
      console.error('Error getting phone numbers:', error);
      res.status(500).json({ error: 'Failed to get phone numbers' });
    }
  });

  app.post('/api/admin/message-search/messages', requireAuth, async (req, res) => {
    try {
      const { phone, startDate, endDate, searchQuery = '', includeContext = true } = req.body;

      console.log(`📋 Admin message search request: phone=[REDACTED], startDate=${startDate}, endDate=${endDate}, searchQuery=${searchQuery ? '[QUERY PROVIDED]' : 'none'}`);

      if (!phone || !startDate || !endDate) {
        return res.status(400).json({ error: 'Phone number and date range are required' });
      }

      const start = new Date(startDate);
      const end = new Date(endDate);

      // Use unified MessageSearchService for admin role
      const result = await messageSearchService.searchMessages({
        phone,
        startDate: start,
        endDate: end,
        searchQuery: searchQuery || undefined,
        includeContext,
        role: 'admin'
      });

      console.log(`✅ Admin search complete: ${result.messages.length} messages returned`);

      res.json({ 
        messages: result.messages, 
        searchContext: result.searchContext,
        hasSearchQuery: !!searchQuery 
      });
    } catch (error) {
      console.error('Error in admin message search:', error);
      res.status(500).json({ error: 'Failed to get messages' });
    }
  });

  app.post('/api/admin/message-search/ai-search', async (req, res) => {
    try {
      const { query, messages, phone, dateRange } = req.body;

      if (!query || !messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: 'Search query and messages are required' });
      }

      // Determine user role and apply appropriate authorization
      const isAdmin = req.session.authenticated;
      const isLegal = (req.session as any).legalAuthenticated;
      const lawyerId = (req.session as any).lawyerId;

      if (!isAdmin && !isLegal) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // Legal role authorization - verify access to client
      if (isLegal && !isAdmin) {
        if (!phone) {
          return res.status(400).json({ error: 'Phone number required for legal searches' });
        }

        // Verify this lawyer has access to this client
        const clientProfile = await storage.getUserProfile(phone);
        if (!clientProfile || clientProfile.attorneyId !== lawyerId) {
          return res.status(403).json({ error: 'Access denied to this client' });
        }

        console.log(`💼 Legal AI search: Lawyer ${lawyerId} searching client [REDACTED]`);
      }

      // Validate 365-day limit for both admin and legal users
      const startDate = new Date(dateRange.startDate);
      const endDate = new Date(dateRange.endDate);
      const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));

      if (daysDiff > 365) {
        const userType = isAdmin ? 'admin' : 'legal';
        return res.status(400).json({ error: `AI search is limited to 365-day periods for ${userType} users` });
      }

      // Use OpenAI to analyze messages and find relevant ones
      const searchResults = await openaiService.searchMessages(query, messages, phone);

      const roleDesc = isAdmin ? 'admin' : 'legal';
      console.log(`🤖 ${roleDesc} AI search complete: ${searchResults.length} results for query "${query}"`);

      res.json({ results: searchResults });
    } catch (error) {
      console.error('Error in AI search:', error);
      res.status(500).json({ error: 'AI search failed' });
    }
  });

  app.post('/api/admin/message-search/export-pdf', requireAuth, async (req, res) => {
    try {
      const { messages, searchQuery, phone, dateRange, includeFullTranscript } = req.body;

      if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: 'Messages are required for PDF export' });
      }

      let allMessagesForFullTranscript: any[] = [];

      if (includeFullTranscript) {
        // Get unique dates from selected messages
        const selectedDates = new Set<string>();
        messages.forEach((msg: any) => {
          const messageDate = new Date(msg.timestampEastern).toISOString().split('T')[0];
          selectedDates.add(messageDate);
        });

        // Fetch all messages for those dates - these will have actual phone numbers from messages table
        for (const date of Array.from(selectedDates)) {
          const startOfDay = `${date} 00:00:00`;
          const endOfDay = `${date} 23:59:59`;

          const dayMessages = await storage.getMessagesByPhoneAndDateRange(
            phone,
            new Date(startOfDay),
            new Date(endOfDay)
          );

          allMessagesForFullTranscript.push(...dayMessages);
        }

        // Remove duplicates and sort by timestamp
        allMessagesForFullTranscript = allMessagesForFullTranscript
          .filter((msg, index, arr) => arr.findIndex(m => m.id === msg.id) === index)
          .sort((a, b) => new Date(a.timestampEastern).getTime() - new Date(b.timestampEastern).getTime());
      }

      // Generate HTML transcript using actual phone numbers from messages
      // The messages passed in should already contain the actual fromPhone/toPhone from the messages table
      const htmlContent = generateHTMLTranscript(
        messages, 
        searchQuery, 
        phone, 
        dateRange, 
        includeFullTranscript ? allMessagesForFullTranscript : null,
        messages.map(m => m.id) // Selected message IDs for bolding
      );

      // Return HTML content for frontend PDF generation
      const htmlForPdf = await generatePDFContentAsHTML(htmlContent);

      res.json({ htmlContent: htmlForPdf });
    } catch (error) {
      console.error('Error generating PDF:', error);
      res.status(500).json({ error: 'Failed to generate PDF' });
    }
  });

  // Remove duplicate SMS webhook registration (already registered above)

  // User Portal Authentication Routes

  // Generate and send OTP
  app.post('/api/user/auth/send-otp', async (req, res) => {
    try {
      const { phoneNumber } = req.body;

      if (!phoneNumber) {
        return res.status(400).json({ error: 'Phone number is required' });
      }

      console.log(`📱 OTP request for phone: ${phoneNumber}`);

      const result = await otpService.sendOTP(phoneNumber, {
        requireActiveRelationship: true
      });

      if (result.success) {
        res.json({ success: true, message: 'Verification code sent' });
      } else {
        res.json({ success: false, message: result.error || 'Unable to send code' });
      }
    } catch (error) {
      console.error('❌ Error sending OTP:', error);
      res.status(500).json({ error: 'Failed to send verification code' });
    }
  });

  // Verify OTP and login
  app.post('/api/user/auth/verify-otp', async (req, res) => {
    try {
      const { phoneNumber, otpCode } = req.body;

      if (!phoneNumber || !otpCode) {
        return res.status(400).json({ error: 'Phone number and OTP code are required' });
      }

      const result = await otpService.verifyOTP(phoneNumber, otpCode);

      if (!result.success) {
        return res.json({ success: false, message: result.error || 'Invalid or expired code' });
      }

      // Store normalized E.164 format in session for all queries/logic
      const normalizedPhone = result.phoneNumber!; // Already in +1XXXXXXXXXX format

      // Create user session
      req.session.userAuthenticated = true;
      req.session.userPhoneNumber = normalizedPhone;

      console.log(`✅ User login successful for ${normalizedPhone}`);
      console.log(`🔍 Session after login:`);
      console.log(`   Session ID: ${req.sessionID}`);
      console.log(`   userAuthenticated: ${req.session.userAuthenticated}`);
      console.log(`   userPhoneNumber: ${req.session.userPhoneNumber}`);
      console.log(`   Full session:`, JSON.stringify(req.session, null, 2));

      // Explicitly save the session to ensure persistence
      req.session.save((err: any) => {
        if (err) {
          console.error('❌ Session save error:', err);
          return res.status(500).json({ error: 'Session save failed' });
        }
        console.log(`💾 Session saved successfully for ${normalizedPhone}`);
        res.json({ 
          success: true, 
          message: 'Login successful',
          phoneNumber: normalizedPhone
        });
      });
    } catch (error) {
      console.error('❌ Error verifying OTP:', error);
      res.status(500).json({ error: 'Failed to verify code' });
    }
  });

  // User auth status
  app.get('/api/user/auth/status', (req, res) => {
    console.log(`🔍 User auth status check:`);
    console.log(`   Session ID: ${req.sessionID}`);
    console.log(`   Request cookies:`, req.headers.cookie);
    console.log(`   userAuthenticated: ${req.session.userAuthenticated}`);
    console.log(`   userPhoneNumber: ${req.session.userPhoneNumber}`);
    console.log(`   Session object:`, JSON.stringify(req.session, null, 2));

    // Return E.164 format - formatting happens only in UI layer
    res.json({
      authenticated: !!req.session.userAuthenticated,
      phoneNumber: req.session.userPhoneNumber || null // Already in +1XXXXXXXXXX format
    });
  });

  // User logout
  app.post('/api/user/auth/logout', (req, res) => {
    req.session.userAuthenticated = false;
    req.session.userPhoneNumber = undefined;
    res.json({ success: true, message: 'Logged out successfully' });
  });

  // Middleware to require user authentication
  const requireUserAuth = (req: any, res: any, next: any) => {
    if (!req.session.userAuthenticated) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    next();
  };

  // User message search - simple phone-based search
  app.post('/api/user/messages/search', requireUserAuth, async (req, res) => {
    try {
      const { startDate, endDate } = req.body;
      const userPhone = req.session.userPhoneNumber;

      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Date range is required' });
      }

      const start = new Date(startDate);
      const end = new Date(endDate);

      // Simple direct phone search - no user ID lookup needed
      const messages = await storage.getMessagesByPhoneAndDateRange(userPhone, start, end);

      console.log(`📨 User search: Found ${messages.length} messages for phone [REDACTED]`);

      // Add direction information based on phone number
      const messagesWithDirection = messages.map(msg => {
        const direction = msg.fromPhone === userPhone ? 'outbound' : 'inbound';
        return {
          ...msg,
          direction
        };
      });

      // Filter out privacy-protected messages (~not saved~)
      const filteredMessages = messagesWithDirection.filter(msg => msg.originalMessage !== '~not saved~');

      console.log(`✅ User search complete: ${filteredMessages.length} messages returned (${messages.length - filteredMessages.length} privacy-protected filtered out)`);

      res.json({ messages: filteredMessages });
    } catch (error) {
      console.error('Error getting user messages:', error);
      res.status(500).json({ error: 'Failed to get messages' });
    }
  });

  // User AI search
  app.post('/api/user/messages/ai-search', requireUserAuth, async (req, res) => {
    try {
      const { query, messages, dateRange, minRelevanceScore } = req.body;
      const userPhone = req.session.userPhoneNumber;

      console.log(`🔍 USER AI SEARCH: Starting request processing`);
      console.log(`   UserPhone: ${userPhone ? '[REDACTED]' : 'none'}`);
      console.log(`   Query: "${query}"`);
      console.log(`   Messages count: ${messages?.length || 0}`);
      console.log(`   DateRange:`, dateRange);
      console.log(`   MinRelevanceScore: ${minRelevanceScore}`);

      if (!userPhone) {
        console.log(`❌ USER AI SEARCH: No user phone in session`);
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      if (!query || !messages || !Array.isArray(messages)) {
        console.log(`❌ USER AI SEARCH: Missing required fields - query: ${!!query}, messages: ${Array.isArray(messages)}, count: ${messages?.length}`);
        return res.status(400).json({ error: 'Search query and messages are required' });
      }

      // Validate 30-day limit for user accounts
      const startDate = new Date(dateRange.startDate);
      const endDate = new Date(dateRange.endDate);
      const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));

      if (daysDiff > 30) {
        return res.status(400).json({ error: 'AI search is limited to 30-day periods for user accounts' });
      }

      console.log(`🤖 AI SEARCH: Query="${query}", Messages=${messages.length}, DateRange=${daysDiff} days`);
      console.log(`📅 AI SEARCH: Start=${startDate.toISOString()}, End=${endDate.toISOString()}`);

      // Debug: Log first few messages to see their structure
      if (messages.length > 0) {
        console.log(`📋 AI SEARCH DEBUG: First message structure:`, JSON.stringify(messages[0], null, 2));
        console.log(`📋 AI SEARCH DEBUG: Message sample (3 messages):`);
        messages.slice(0, 3).forEach((msg, i) => {
          console.log(`  ${i + 1}. ID: ${msg.id}, Content: "${msg.processed_message || msg.finalMessage || msg.original_message || msg.originalMessage || 'NO CONTENT'}"`);
        });
      }

      if (messages.length === 0) {
        console.log(`⚠️  AI SEARCH: No messages provided for search`);
        return res.json({ results: [] });
      }

      // Use provided relevance threshold or default to 65
      const relevanceThreshold = typeof minRelevanceScore === 'number' ? minRelevanceScore : 65;
      console.log(`🎯 AI SEARCH: Using relevance threshold: ${relevanceThreshold}%`);

      console.log(`🤖 USER AI SEARCH: Calling OpenAI service with threshold ${relevanceThreshold}`);

      const searchResults = await openaiService.searchMessages(query, messages, userPhone, relevanceThreshold);

      console.log(`✅ USER AI SEARCH COMPLETE: OpenAI returned ${searchResults.length} results`);
      console.log(`📋 USER AI SEARCH: First result sample:`, searchResults[0] ? {
        id: searchResults[0].id,
        relevanceScore: searchResults[0].relevanceScore,
        hasExplanation: !!searchResults[0].aiExplanation
      } : 'No results');

      res.json({ results: searchResults });
    } catch (error) {
      console.error('Error in user AI search:', error);
      res.status(500).json({ error: 'AI search failed' });
    }
  });

  // User PDF export
  app.post('/api/user/messages/export-pdf', requireUserAuth, async (req, res) => {
    try {
      const { messages, searchQuery, dateRange, includeFullTranscript } = req.body;

      console.log(`📄 User PDF export request for ${req.session.userPhoneNumber}`);

      // Apply PDF export filters here if needed
        const pdfMessages = filteredMessages.filter(msg => {
          // Only include messages that were actually sent/delivered (exclude pending approvals)
          return msg.deliveryStatus !== 'failed' && 
                 msg.deliveryStatus !== 'undelivered' && 
                 msg.deliveryStatus !== 'queued' && 
                 msg.deliveryStatus !== 'pending';
        });

      res.json({
        success: true,
        message: 'HTML content prepared successfully for user',
        htmlContent: `<!DOCTYPE html><html><head><title>User Message Transcript</title></head><body><!-- PDF generation handled on frontend --></body></html>`
      });

    } catch (error) {
      console.error('❌ User PDF export error:', error);
      res.status(500).json({ error: 'Failed to prepare PDF content' });
    }
  });

  // Get user config (blocked topics and children)
  app.get('/api/user/config', requireUserAuth, async (req, res) => {
    try {
      const userPhone = req.session.userPhoneNumber;

      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      // Get user's relationship using the correct storage method
      const relationship = await storage.getRelationshipByPhoneNumber(userPhone);

      if (!relationship) {
        return res.status(404).json({ error: 'No relationship found for user' });
      }

      // Get blocked topics
      const blockedTopics = await storage.getUserBlockedTopics(userPhone);

      // Get children
      console.log('👶 [CONFIG] Fetching children for user:', userPhone);
      const children = await storage.getUserChildren(userPhone);
      console.log('👶 [CONFIG] Retrieved children count:', children.length);
      children.forEach((child, idx) => {
        console.log(`👶 [CONFIG] Child ${idx + 1}:`, {
          id: child.id,
          name: child.name,
          nickname: child.nickname,
          age: child.age
        });
      });

      // Get or create moderation settings
      const moderationSettings = await storage.getOrCreateModerationSettings(userPhone);

      res.json({
        relationshipId: relationship.id,
        blockedTopics: blockedTopics.map(t => ({
          id: t.id,
          topicName: t.topicName,
          description: t.topicDescription,
          severity: t.severity
        })),
        children: children.map(c => ({
          id: c.id,
          name: c.name,
          nickname: c.nickname,
          age: c.age
        })),
        moderationSettings: {
          focusChildrenOnly: moderationSettings.focusChildrenOnly,
          allowPersonalRelationship: moderationSettings.allowPersonalRelationship,
          profanitySetting: moderationSettings.profanitySetting,
          profanityStrictness: moderationSettings.profanityStrictness,
          kindnessSetting: moderationSettings.kindnessSetting
        }
      });
    } catch (error) {
      console.error('Error getting user config:', error);
      res.status(500).json({ error: 'Failed to get user configuration' });
    }
  });

  // Add child
  app.post('/api/user/config/children', requireUserAuth, async (req, res) => {
    try {
      const { name, age, nickname } = req.body;
      const userPhone = req.session.userPhoneNumber;
      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      // Normalize phone number to E.164 format for database lookup
      const normalizedPhone = phoneFormatToStore(userPhone);
      const relationship = await storage.getRelationshipByPhoneNumber(normalizedPhone);

      if (!relationship) {
        return res.status(404).json({ error: 'User relationship not found' });
      }

      // Create child for the authenticated user's phone number
      const child = await storage.createUserChild({
        parentPhone: userPhone,
        childName: name,
        childAge: age,
        childNickname: nickname || null
      });

      res.json({ success: true, child });
    } catch (error) {
      console.error('Error adding child:', error);
      res.status(500).json({ error: 'Failed to add child' });
    }
  });

  // Update child
  app.put('/api/user/config/children/:id', requireUserAuth, async (req, res) => {
    try {
      const childId = parseInt(req.params.id);
      const { name, age, nickname } = req.body;
      const userPhone = req.session.userPhoneNumber;

      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      // Verify the child belongs to this user
      const child = await storage.getUserChild(childId);
      if (!child) {
        return res.status(404).json({ error: 'Child not found' });
      }

      // Decrypt and compare phone numbers using existing encryption service
      let childParentPhone = child.parentPhone;
      if (childParentPhone && (childParentPhone.startsWith('det:') || childParentPhone.startsWith('enc:'))) {
        childParentPhone = deterministicEncryptionService.decryptDeterministic(childParentPhone);
      }

      const normalizedUserPhone = phoneFormatToStore(userPhone);
      const normalizedChildPhone = phoneFormatToStore(childParentPhone);

      if (normalizedChildPhone !== normalizedUserPhone) {
        return res.status(403).json({ error: 'Unauthorized to update this child' });
      }

      // Update the child
      console.log('🔧 [CHILD UPDATE] Calling storage.updateUserChild with:', {
        childId,
        name: name,
        age: age ? parseInt(age) : null,
        nickname: nickname || null
      });

      const updated = await storage.updateUserChild(childId, {
        childName: name,
        childAge: age ? parseInt(age) : null,
        childNickname: nickname || null
      });

      console.log('🔧 [CHILD UPDATE] Update result:', {
        id: updated?.id,
        childName: updated?.childName,
        childNickname: updated?.childNickname,
        childAge: updated?.childAge
      });

      res.json({ success: true, child: updated });
    } catch (error) {
      console.error('Error updating child:', error);
      res.status(500).json({ error: 'Failed to update child' });
    }
  });

  // Delete child
  app.delete('/api/user/config/children/:id', requireUserAuth, async (req, res) => {
    try {
      const childId = parseInt(req.params.id);
      const userPhone = req.session.userPhoneNumber;
      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      // Normalize phone number to E.164 format for database lookup
      const normalizedPhone = phoneFormatToStore(userPhone);
      const relationship = await storage.getRelationshipByPhoneNumber(normalizedPhone);

      if (!relationship) {
        return res.status(404).json({ error: 'User relationship not found' });
      }

      // Verify child belongs to user
      const child = await storage.getUserChildById(childId);
      if (!child) {
        return res.status(404).json({ error: 'Child not found' });
      }

      // Verify child belongs to the authenticated user
      const childParentPhone = child.parentPhone.includes(':') 
        ? deterministicEncryptionService.decryptDeterministic(child.parentPhone) 
        : child.parentPhone;

      if (childParentPhone !== userPhone) {
        return res.status(403).json({ error: 'Unauthorized' });
      }

      await storage.deleteUserChild(childId);
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting child:', error);
      res.status(500).json({ error: 'Failed to delete child' });
    }
  });

  // Add blocked topic
  app.post('/api/user/config/blocked-topics', requireUserAuth, async (req, res) => {
    try {
      const { topicName, description, severity } = req.body;
      const userPhone = req.session.userPhoneNumber;
      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      // Normalize phone number to E.164 format for database lookup
      const normalizedPhone = phoneFormatToStore(userPhone);
      const relationship = await storage.getRelationshipByPhoneNumber(normalizedPhone);

      if (!relationship) {
        return res.status(404).json({ error: 'User relationship not found' });
      }

      // Create blocked topic for the authenticated user's phone number
      const topic = await storage.createUserBlockedTopic({
        parentPhone: userPhone,
        topicName: topicName,
        topicDescription: description || null,
        severity: severity || 'medium'
      });

      res.json({ success: true, topic });
    } catch (error) {
      console.error('Error adding blocked topic:', error);
      res.status(500).json({ error: 'Failed to add blocked topic' });
    }
  });

  // Update moderation settings
  app.put('/api/user/config/moderation-settings', requireUserAuth, async (req, res) => {
    try {
      const userPhone = req.session.userPhoneNumber;
      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      const { focusChildrenOnly, allowPersonalRelationship, profanitySetting, profanityStrictness, kindnessSetting } = req.body;

      // Validate inputs
      const validProfanitySettings = ['dont-allow', 'allow-non-targeting'];
      const validProfanityStrictness = ['avoid-all', 'block-severe'];
      const validKindnessSettings = ['nice', 'direct'];

      if (profanitySetting && !validProfanitySettings.includes(profanitySetting)) {
        return res.status(400).json({ error: 'Invalid profanity setting' });
      }

      if (profanityStrictness && !validProfanityStrictness.includes(profanityStrictness)) {
        return res.status(400).json({ error: 'Invalid profanity strictness' });
      }

      if (kindnessSetting && !validKindnessSettings.includes(kindnessSetting)) {
        return res.status(400).json({ error: 'Invalid kindness setting' });
      }

      // Get existing settings or create defaults
      const existingSettings = await storage.getOrCreateModerationSettings(userPhone);

      // Update settings
      const updated = await storage.updateModerationSettings(userPhone, {
        focusChildrenOnly: focusChildrenOnly ?? existingSettings.focusChildrenOnly,
        allowPersonalRelationship: allowPersonalRelationship ?? existingSettings.allowPersonalRelationship,
        profanitySetting: profanitySetting ?? existingSettings.profanitySetting,
        profanityStrictness: profanityStrictness ?? existingSettings.profanityStrictness,
        kindnessSetting: kindnessSetting ?? existingSettings.kindnessSetting
      });

      console.log(`⚙️ Updated moderation settings for ${userPhone}`);
      res.json({ success: true, settings: updated });
    } catch (error) {
      console.error('Error updating moderation settings:', error);
      res.status(500).json({ error: 'Failed to update moderation settings' });
    }
  });

  // Delete blocked topic
  app.delete('/api/user/config/blocked-topics/:id', requireUserAuth, async (req, res) => {
    try {
      const topicId = parseInt(req.params.id);
      const userPhone = req.session.userPhoneNumber;
      if (!userPhone) {
        return res.status(401).json({ error: 'User phone number not found in session' });
      }

      // Normalize phone number to E.164 format for database lookup
      const normalizedPhone = phoneFormatToStore(userPhone);
      const relationship = await storage.getRelationshipByPhoneNumber(normalizedPhone);

      if (!relationship) {
        return res.status(404).json({ error: 'User relationship not found' });
      }

      // Verify topic belongs to user
      const topic = await storage.getUserBlockedTopicById(topicId);
      if (!topic) {
        return res.status(404).json({ error: 'Topic not found' });
      }

      // Verify topic belongs to the authenticated user
      const topicParentPhone = topic.parentPhone.includes(':') 
        ? deterministicEncryptionService.decryptDeterministic(topic.parentPhone) 
        : topic.parentPhone;

      if (topicParentPhone !== userPhone) {
        return res.status(403).json({ error: 'Unauthorized' });
      }

      await storage.deleteUserBlockedTopic(topicId);
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting blocked topic:', error);
      res.status(500).json({ error: 'Failed to delete blocked topic' });
    }
  });

  // Get available lawyers for attorney selection
  app.get('/api/user/lawyers', requireUserAuth, async (req, res) => {
    try {
      const lawyers = await storage.getAllLawyers();
      res.json({ lawyers });
    } catch (error) {
      console.error('Error getting lawyers:', error);
      res.status(500).json({ error: 'Failed to get lawyers' });
    }
  });

  // User profile endpoints for media preferences
  app.get('/api/user/profile', requireUserAuth, async (req, res) => {
    try {
      const userPhone = (req.session as any).userPhoneNumber;

      console.log(`👤 User profile request: session=${userPhone}`);

      // Session already stores E.164 format
      let profile = await storage.getUserProfile(userPhone);

      // Create profile with default settings if it doesn't exist
      if (!profile) {
        console.log(`🆕 Creating new user profile for ${normalizedPhone}`);
        profile = await storage.createUserProfile({
          phoneNumber: normalizedPhone,
          acceptsMediaContent: true,
          displayName: null
        });
      }

      res.json({ profile });
    } catch (error) {
      console.error('Error getting user profile:', error);
      res.status(500).json({ error: 'Failed to get user profile' });
    }
  });

  app.put('/api/user/profile', requireUserAuth, async (req, res) => {
    try {
      const userPhone = (req.session as any).userPhoneNumber;
      const { acceptsMediaContent, displayName, attorneyId } = req.body;

      console.log('🔧 PUT /api/user/profile request:');
      console.log('  userPhone (session):', userPhone);
      console.log('  acceptsMediaContent:', acceptsMediaContent);
      console.log('  displayName:', displayName);
      console.log('  attorneyId (raw):', attorneyId, 'type:', typeof attorneyId);

      // Validate input
      if (typeof acceptsMediaContent !== 'boolean') {
        return res.status(400).json({ error: 'acceptsMediaContent must be a boolean' });
      }

      // Validate attorneyId if provided
      if (attorneyId !== null && attorneyId !== undefined) {
        if (typeof attorneyId !== 'number' || attorneyId <= 0) {
          return res.status(400).json({ error: 'attorneyId must be a positive number or null' });
        }

        // Verify attorney exists
        const attorney = await storage.getLawyerById(attorneyId);
        if (!attorney) {
          return res.status(400).json({ error: 'Attorney not found' });
        }
      }

      const finalAttorneyId = attorneyId !== undefined && attorneyId !== null ? attorneyId : null;
      console.log('  finalAttorneyId:', finalAttorneyId, 'type:', typeof finalAttorneyId);

      await storage.updateUserProfile(userPhone, {
        acceptsMediaContent,
        displayName: displayName || null,
        attorneyId: finalAttorneyId
      });

      const updatedProfile = await storage.getUserProfile(userPhone);
      console.log('  updated profile attorneyId:', updatedProfile?.attorneyId);
      res.json({ success: true, profile: updatedProfile });
    } catch (error) {
      console.error('Error updating user profile:', error);
      res.status(500).json({ error: 'Failed to update user profile' });
    }
  });

  // Admin endpoints for managing user profiles
  app.get('/api/admin/user-profiles', requireAuth, debugMiddleware('Admin User Profiles'), async (req, res) => {
    try {
      DebugLogger.startOperation('getAllUserProfiles', { 
        endpoint: '/api/admin/user-profiles',
        sessionId: req.sessionID 
      });

      const profiles = await storage.getAllUserProfiles();

      DebugLogger.endOperation('getAllUserProfiles', true, { 
        count: profiles.length 
      });

      res.json({ profiles });
    } catch (error) {
      DebugLogger.error('Failed to get user profiles', error, { 
        endpoint: '/api/admin/user-profiles',
        sessionId: req.sessionID 
      });
      DebugLogger.endOperation('getAllUserProfiles', false);

      console.error('Error getting user profiles:', error);
      res.status(500).json({ error: 'Failed to get user profiles' });
    }
  });

  app.put('/api/admin/user-profiles/:id', requireAuth, async (req, res) => {
    try {
      const profileId = parseInt(req.params.id);
      const { acceptsMediaContent, displayName, attorneyId } = req.body;

      // Validate input
      if (typeof acceptsMediaContent !== 'boolean') {
        return res.status(400).json({ error: 'acceptsMediaContent must be a boolean' });
      }

      // Validate attorneyId if provided
      if (attorneyId !== null && attorneyId !== undefined) {
        if (typeof attorneyId !== 'number' || attorneyId <= 0) {
          return res.status(400).json({ error: 'attorneyId must be a positive number or null' });
        }

        // Verify attorney exists
        const attorney = await storage.getLawyerById(attorneyId);
        if (!attorney) {
          return res.status(400).json({ error: 'Attorney not found' });
        }
      }

      // Get the profile to find the phone number
      const existingProfile = await storage.getUserProfileById(profileId);
      if (!existingProfile) {
        return res.status(404).json({ error: 'User profile not found' });
      }

      const finalAttorneyId = attorneyId !== undefined && attorneyId !== null ? attorneyId : null;

      await storage.updateUserProfile(existingProfile.phoneNumber, {
        acceptsMediaContent,
        displayName: displayName || null,
        attorneyId: finalAttorneyId
      });

      const updatedProfile = await storage.getUserProfileById(profileId);
      res.json({ success: true, profile: updatedProfile });
    } catch (error) {
      console.error('Error updating user profile:', error);
      res.status(500).json({ error: 'Failed to update user profile' });
    }
  });

  // Debug endpoint to test encryption/decryption
  app.get('/api/debug/user-profiles', requireAuth, async (req, res) => {
    try {
      const profiles = await db.select().from(userProfiles).limit(5);
      const debugInfo = [];

      for (const profile of profiles) {
        try {
          const decrypted = deterministicEncryptionService.decryptDeterministic(profile.phoneNumber);
          debugInfo.push({
            id: profile.id,
            encrypted: profile.phoneNumber,
            decrypted: decrypted,
            status: 'success'
          });
        } catch (error) {
          debugInfo.push({
            id: profile.id,
            encrypted: profile.phoneNumber,
            error: error instanceof Error ? error.message : 'Unknown error',
            status: 'failed'
          });
        }
      }

      res.json({ debugInfo });
    } catch (error) {
      console.error('Debug endpoint error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Endpoint to regenerate all user profiles with clean encryption
  app.post('/api/admin/regenerate-user-profiles', requireAuth, async (req, res) => {
    try {
      // Get all unique phone numbers from relationships, handling mixed encryption
      const rawRelationships = await db.select().from(relationships).where(isNull(relationships.endedAt));
      const phoneNumbers = new Set<string>();

      for (const rel of rawRelationships) {
        // Handle parent_a_phone
        let phoneA = rel.parentAPhone;
        if (phoneA.includes(':')) {
          // It's encrypted, decrypt it
          try {
            phoneA = deterministicEncryptionService.decryptDeterministic(phoneA);
          } catch (error) {
            console.error(`Failed to decrypt parent_a_phone: ${phoneA}`);
            continue;
          }
        }
        phoneNumbers.add(phoneA);

        // Handle parent_b_phone
        let phoneB = rel.parentBPhone;
        if (phoneB !== 'TALKBACK') {
          if (phoneB.includes(':')) {
            // It's encrypted, decrypt it
            try {
              phoneB = deterministicEncryptionService.decryptDeterministic(phoneB);
            } catch (error) {
              console.error(`Failed to decrypt parent_b_phone: ${phoneB}`);
              continue;
            }
          }
          phoneNumbers.add(phoneB);
        }
      }

      // Clear existing user profiles to start fresh
      await db.delete(userProfiles);

      // Create new profiles for each unique phone number
      const newProfiles = [];
      for (const phone of Array.from(phoneNumbers)) {
        try {
          const encryptedPhone = deterministicEncryptionService.encryptDeterministic(phone);
          const [newProfile] = await db.insert(userProfiles).values({
            phoneNumber: encryptedPhone,
            acceptsMediaContent: true
          }).returning();

          newProfiles.push({
            id: newProfile.id,
            phoneNumber: phone,
            acceptsMediaContent: newProfile.acceptsMediaContent
          });
          console.log(`✅ Created profile for ${phone} with ID ${newProfile.id}`);
        } catch (error) {
          console.error(`Failed to create profile for ${phone}:`, error);
        }
      }

      console.log(`✅ Regenerated ${newProfiles.length} user profiles`);
      res.json({ 
        success: true, 
        profilesCreated: newProfiles.length,
        profiles: newProfiles 
      });
    } catch (error) {
      console.error('Error regenerating user profiles:', error);
      res.status(500).json({ error: 'Failed to regenerate user profiles' });
    }
  });

  // Endpoint to backfill missing user profiles for existing relationships (non-destructive)
  app.post('/api/admin/backfill-user-profiles', requireAuth, async (req, res) => {
    try {
      console.log('🔄 Starting user profile backfill...');
      const results = await storage.backfillUserProfiles();

      res.json({ 
        success: true, 
        message: 'User profile backfill completed',
        results
      });
    } catch (error) {
      console.error('Error in backfill user profiles:', error);
      res.status(500).json({ error: 'Failed to backfill user profiles' });
    }
  });

  // Legal Partner Authentication and Registration Routes
  app.post('/api/legal/signup', async (req, res) => {
    try {
      const { name, city, state, cellPhone, alternatePhone } = req.body;

      // Validate required fields
      if (!name || !city || !state || !cellPhone) {
        return res.status(400).json({ error: 'Missing required fields' });
      }

      // Normalize phone number to +1 format
      const normalizedPhone = phoneFormatToStore(cellPhone);

      // Check if lawyer already exists
      const existingLawyer = await storage.getLawyerByPhone(normalizedPhone);
      if (existingLawyer) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }

      // Store signup data temporarily in session for verification
      (req.session as any).pendingLawyerSignup = {
        name: name.trim(),
        city: city.trim(),
        state: state.toUpperCase(),
        cellPhone: normalizedPhone,
        alternatePhone: alternatePhone || null,
        smsAcknowledged: true // User explicitly acknowledged SMS OTP requirement
      };

      // Check if dev mode bypass applies
      const isDevMode = process.env.OTP_DEV_MODE === '1';
      const isDevPhone = normalizedPhone === '+14708278275';

      if (isDevMode && isDevPhone) {
        console.log(`🔧 DEV MODE: Legal signup - bypassing OTP for ${normalizedPhone}`);
        // In dev mode, still send the success response to trigger OTP step
        // The verification endpoint will handle the bypass
        res.json({ success: true, message: 'Verification code sent (dev mode)' });
      } else {
        // Generate and send OTP for verification
        const result = await otpService.sendOTP(normalizedPhone, {
          requireActiveRelationship: false,
          messageTemplate: (code: string) => `Your SayWell Legal Partner verification code is: ${code}. This code expires in 3 minutes.`
        });

        if (!result.success) {
          return res.status(500).json({ error: result.error || 'Failed to send verification code' });
        }

        res.json({ success: true, message: 'Verification code sent' });
      }
    } catch (error) {
      console.error('Legal signup error:', error);
      res.status(500).json({ error: 'Registration failed' });
    }
  });

  app.post('/api/legal/signup/verify', async (req, res) => {
    try {
      const { phoneNumber, otpCode } = req.body;

      if (!phoneNumber || !otpCode) {
        return res.status(400).json({ error: 'Phone number and OTP code required' });
      }

      // Verify OTP
      const result = await otpService.verifyOTP(phoneNumber, otpCode);
      if (!result.success) {
        return res.status(400).json({ error: result.error || 'Invalid or expired verification code' });
      }

      const normalizedPhone = phoneFormatToStore(result.phoneNumber!);

      // Get pending signup data from session
      const pendingSignup = (req.session as any).pendingLawyerSignup;
      if (!pendingSignup) {
        return res.status(400).json({ error: 'No pending signup found. Please start the signup process again.' });
      }

      // Create the lawyer record now that OTP is verified
      const newLawyer = await storage.createLawyer(pendingSignup);
      console.log('Created lawyer record:', {
        id: newLawyer.id,
        name: newLawyer.name,
        smsAcknowledged: newLawyer.smsAcknowledged,
        pendingSignupData: pendingSignup
      });

      // Clear pending signup from session
      delete (req.session as any).pendingLawyerSignup;

      res.json({ 
        success: true, 
        message: 'Account created successfully',
        lawyer: { 
          id: newLawyer.id, 
          name: newLawyer.name,
          smsAcknowledged: newLawyer.smsAcknowledged 
        }
      });
    } catch (error) {
      console.error('Legal signup verification error:', error);
      res.status(500).json({ error: 'Verification failed' });
    }
  });

  app.post('/api/legal/auth/request-otp', async (req, res) => {
    try {
      const { phoneNumber } = req.body;

      if (!phoneNumber) {
        return res.status(400).json({ error: 'Phone number required' });
      }

      // Check if lawyer exists
      const lawyer = await storage.getLawyerByPhone(phoneNumber);
      if (!lawyer) {
        return res.status(404).json({ error: 'Phone number not registered' });
      }

      const result = await otpService.sendOTP(phoneNumber, {
        requireActiveRelationship: false,
        messageTemplate: (code: string) => `Your SayWell Legal Partner login code is: ${code}. This code expires in 3 minutes.`
      });

      if (result.success) {
        res.json({ success: true, message: 'Verification code sent' });
      } else {
        res.status(500).json({ error: result.error || 'Failed to send verification code' });
      }
    } catch (error) {
      console.error('Legal auth request OTP error:', error);
      res.status(500).json({ error: 'Failed to send verification code' });
    }
  });

  app.post('/api/legal/auth/verify-otp', async (req, res) => {
    try {
      const { phoneNumber, otpCode } = req.body;

      if (!phoneNumber || !otpCode) {
        return res.status(400).json({ error: 'Phone number and OTP code required' });
      }

      // Check if we're in dev mode - if so, skip OTP verification
      const isDevMode = process.env.OTP_DEV_MODE === '1';
      console.log(`🔐 OTP verification attempt for ${phoneNumber}`);

      if (isDevMode) {
        console.log(`🔧 DEV MODE: Bypassing OTP verification for ${phoneNumber} (OTP_DEV_MODE enabled)`);

        // In dev mode, just verify lawyer exists and authenticate
        const lawyer = await storage.getLawyerByPhone(phoneNumber);
        if (!lawyer) {
          return res.status(404).json({ error: 'Lawyer not found' });
        }

        // Set up legal session immediately
        (req.session as any).legalAuthenticated = true;
        (req.session as any).lawyerId = lawyer.id;
        (req.session as any).lawyerPhone = phoneNumber;

        console.log(`✅ DEV MODE: Legal login successful for ${phoneNumber} (bypassed OTP)`);
        return res.json({ success: true, lawyer: { id: lawyer.id, name: lawyer.name } });
      }

      // Production mode: verify OTP normally
      const result = await otpService.verifyOTP(phoneNumber, otpCode);

      if (!result.success) {
        return res.status(400).json({ error: result.error || 'Invalid or expired verification code' });
      }

      // Get lawyer info
      const lawyer = await storage.getLawyerByPhone(result.phoneNumber!);
      if (!lawyer) {
        return res.status(404).json({ error: 'Lawyer not found' });
      }

      // Set up legal session - use the same pattern as admin auth (no explicit save)
      (req.session as any).legalAuthenticated = true;
      (req.session as any).lawyerId = lawyer.id;
      (req.session as any).lawyerPhone = result.phoneNumber;

      console.log(`✅ Legal login successful for ${result.phoneNumber}`);
      console.log(`🔍 Session after login:`);
      console.log(`   Session ID: ${req.sessionID}`);
      console.log(`   legalAuthenticated: ${(req.session as any).legalAuthenticated}`);
      console.log(`   lawyerId: ${(req.session as any).lawyerId}`);
      console.log(`   lawyerPhone: ${(req.session as any).lawyerPhone}`);
      console.log(`   Full session: ${JSON.stringify(req.session, null, 2)}`);

      res.json({ success: true, lawyer: { id: lawyer.id, name: lawyer.name } });
    } catch (error) {
      console.error('Legal auth verify OTP error:', error);
      res.status(500).json({ error: 'Authentication failed' });
    }
  });

  // Legal auth status
  app.get('/api/legal/auth/status', (req, res) => {
    const legalAuth = (req.session as any).legalAuthenticated;
    const lawyerId = (req.session as any).lawyerId;
    const lawyerPhone = (req.session as any).lawyerPhone;

    console.log(`🔍 Legal auth status check:`);
    console.log(`   Session ID: ${req.sessionID}`);
    console.log(`   Request cookies: ${req.headers.cookie}`);
    console.log(`   legalAuthenticated: ${legalAuth}`);
    console.log(`   lawyerId: ${lawyerId}`);
    console.log(`   lawyerPhone: ${lawyerPhone}`);
    console.log(`   Session object: ${JSON.stringify(req.session, null, 2)}`);

    res.json({
      authenticated: !!legalAuth,
      lawyerId: lawyerId || null,
      phoneNumber: lawyerPhone || null
    });
  });

  // Legal logout
  app.post('/api/legal/auth/logout', (req, res) => {
    (req.session as any).legalAuthenticated = false;
    (req.session as any).lawyerId = null;
    (req.session as any).lawyerPhone = null;
    res.json({ success: true, message: 'Logged out successfully' });
  });

  // Legal profile endpoint
  app.get('/api/legal/profile', async (req, res) => {
    try {
      const legalAuth = (req.session as any).legalAuthenticated;
      const lawyerPhone = (req.session as any).lawyerPhone;

      if (!legalAuth || !lawyerPhone) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      const lawyer = await storage.getLawyerByPhone(lawyerPhone);
      if (!lawyer) {
        return res.status(404).json({ error: 'Lawyer profile not found' });
      }

      res.json({
        id: lawyer.id,
        name: lawyer.name,
        city: lawyer.city,
        state: lawyer.state,
        cellPhone: lawyer.cellPhone
      });
    } catch (error) {
      console.error('Legal profile error:', error);
      res.status(500).json({ error: 'Failed to get profile' });
    }
  });

  // Legal clients endpoint
  app.get('/api/legal/clients', async (req, res) => {
    try {
      const legalAuth = (req.session as any).legalAuthenticated;
      const lawyerId = (req.session as any).lawyerId;

      if (!legalAuth || !lawyerId) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      // For now, return clients that have selected this lawyer as their attorney
      // In a real implementation, this would be more sophisticated
      const allProfiles = await storage.getAllUserProfiles();
      const clients = allProfiles
        .filter(profile => profile.attorneyId === lawyerId)
        .map(profile => ({
          id: profile.id,
          phoneNumber: profile.phoneNumber,
          displayName: profile.displayName,
          createdAt: profile.createdAt
        }));

      res.json({ clients });
    } catch (error) {
      console.error('Legal clients error:', error);
      res.status(500).json({ error: 'Failed to get clients' });
    }
  });

  // Legal messages endpoint
  app.get('/api/legal/messages', async (req, res) => {
    try {
      const legalAuth = (req.session as any).legalAuthenticated;
      const lawyerId = (req.session as any).lawyerId;

      if (!legalAuth || !lawyerId) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      const { clientPhone, search, dateRange, moderationFilter } = req.query;

      if (!clientPhone) {
        return res.json({ messages: [] });
      }

      // Verify this lawyer has access to this client
      const clientProfile = await storage.getUserProfile(clientPhone as string);
      if (!clientProfile || clientProfile.attorneyId !== lawyerId) {
        return res.status(403).json({ error: 'Access denied to this client' });
      }

      // Get all clients for this lawyer to create verified client phones list
      const allProfiles = await storage.getAllUserProfiles();
      const verifiedClientPhones = allProfiles
        .filter(profile => profile.attorneyId === lawyerId)
        .map(profile => profile.phoneNumber);

      console.log(`👤 Legal search: Lawyer ${lawyerId} has ${verifiedClientPhones.length} verified clients`);

      // Get date range
      let startDate, endDate;
      const now = new Date();

      switch (dateRange) {
        case '7d':
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case '30d':
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          break;
        case '90d':
          startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
          break;
        default:
          startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000); // 1 year default
      }
      endDate = now;

      // Use unified MessageSearchService for legal role with verified client list
      const result = await messageSearchService.searchMessages({
        phone: clientPhone as string,
        startDate,
        endDate,
        searchQuery: search as string || undefined,
        role: 'legal',
        verifiedClientPhones
      });

      console.log(`💬 Legal search: Retrieved ${result.messages.length} messages for client [REDACTED]`);

      // Apply additional legal-specific filtering for moderation action
      let filteredMessages = result.messages;
      if (moderationFilter && moderationFilter !== 'all') {
        filteredMessages = filteredMessages.filter(msg => 
          msg.moderationAction === moderationFilter
        );
      }

      // Format messages for legal dashboard
      const formattedMessages = filteredMessages.map(msg => ({
        id: msg.id,
        timestamp: msg.timestampEastern,
        fromPhone: msg.fromPhone,
        toPhone: msg.toPhone,
        originalMessage: msg.originalMessage,
        finalMessage: msg.finalMessage,
        moderationAction: msg.moderationAction,
        status: msg.deliveryStatus || 'delivered'
      }));

      console.log(`✅ Legal search complete: ${formattedMessages.length} messages returned after filtering`);

      res.json({ messages: formattedMessages });
    } catch (error) {
      console.error('Legal messages error:', error);
      res.status(500).json({ error: 'Failed to get messages' });
    }
  });

  // Proxy numbers API routes
  app.get('/api/proxy-numbers', async (req, res) => {
    try {
      const proxyNumbers = await storage.getActiveProxyNumbers();
      res.json(proxyNumbers);
    } catch (error) {
      console.error('Error getting proxy numbers:', error);
      res.status(500).json({ error: 'Failed to get proxy numbers' });
    }
  });

  // Utilities API routes
  // Get current message logging level
  app.get('/api/admin/utilities/message-logging-level', requireAuth, async (req, res) => {
    try {
      const level = runtimeMessageLoggingLevel || process.env.MESSAGE_PROCESSING_LOGGING || 'Full';
      res.json({ 
        level,
        isRuntimeOverride: runtimeMessageLoggingLevel !== null
      });
    } catch (error) {
      console.error('Error getting message logging level:', error);
      res.status(500).json({ error: 'Failed to get message logging level' });
    }
  });

  // Update message logging level in real-time (no restart required)
  app.post('/api/admin/utilities/message-logging-level', requireAuth, async (req, res) => {
    try {
      const { level } = req.body;

      if (!['Full', 'Light', 'None'].includes(level)) {
        return res.status(400).json({ error: 'Invalid logging level. Must be Full, Light, or None' });
      }

      runtimeMessageLoggingLevel = level;
      console.log(`📝 Message logging level updated to: ${level} (runtime override active)`);

      res.json({ 
        success: true, 
        level,
        message: 'Logging level updated successfully - effective immediately'
      });
    } catch (error) {
      console.error('Error updating message logging level:', error);
      res.status(500).json({ error: 'Failed to update message logging level' });
    }
  });

  // Reset message logging level to environment variable default
  app.delete('/api/admin/utilities/message-logging-level', requireAuth, async (req, res) => {
    try {
      runtimeMessageLoggingLevel = null;
      const envLevel = process.env.MESSAGE_PROCESSING_LOGGING || 'Full';
      console.log(`📝 Message logging level reset to environment variable: ${envLevel}`);

      res.json({ 
        success: true, 
        level: envLevel,
        message: 'Logging level reset to environment variable default'
      });
    } catch (error) {
      console.error('Error resetting message logging level:', error);
      res.status(500).json({ error: 'Failed to reset message logging level' });
    }
  });

  app.post('/api/admin/utilities/run-msg-import', requireAuth, async (req, res) => {
    try {
      console.log('🚀 Starting message import utility...');
      console.log('📂 Current working directory:', process.cwd());

      // Using imported modules (moved to top of file)

      // Check if scripts exist
      const scripts = [
        'scripts/upload-csv-messages.js',
        'scripts/encrypt-imported-messages.js', 
        'scripts/migrate-imported-to-messages.js'
      ];

      console.log('🔍 Checking script files...');
      for (const script of scripts) {
        if (!fs.existsSync(script)) {
          const errorMsg = `Script not found: ${script}`;
          console.error('❌ SCRIPT CHECK FAILED:', errorMsg);
          throw new Error(errorMsg);
        }
        console.log(`✅ Found script: ${script}`);
      }

      // Check if CSV file exists
      console.log('🔍 Checking CSV file...');
      const csvPaths = ['Mock-conv.csv', 'attached_assets/Mock-conv.csv'];
      let csvFile = null;

      for (const csvPath of csvPaths) {
        if (fs.existsSync(csvPath)) {
          csvFile = csvPath;
          console.log(`✅ Found CSV file: ${csvPath}`);
          break;
        }
      }

      if (!csvFile) {
        const errorMsg = 'CSV file Mock-conv.csv not found in root or attached_assets directory';
        console.error('❌ CSV CHECK FAILED:', errorMsg);
        console.error('📁 Available files in root:', fs.readdirSync('.').filter(f => f.endsWith('.csv')));
        if (fs.existsSync('attached_assets')) {
          console.error('📁 Available files in attached_assets:', fs.readdirSync('attached_assets').filter(f => f.endsWith('.csv')));
        }
        throw new Error(errorMsg);
      }

      // Function to run a script and return a promise
      const runScript = (scriptPath: string, args: string[] = []): Promise<{ stdout: string; stderr: string }> => {
        return new Promise((resolve, reject) => {
          console.log(`🔧 Executing: node ${scriptPath} ${args.join(' ')}`);

          const child = spawn('node', [scriptPath, ...args], {
            cwd: process.cwd(),
            stdio: ['pipe', 'pipe', 'pipe']
          });

          let stdout = '';
          let stderr = '';

          child.stdout.on('data', (data: Buffer) => {
            const output = data.toString();
            stdout += output;
            console.log(`[${scriptPath}] ${output.trim()}`);
          });

          child.stderr.on('data', (data: Buffer) => {
            const output = data.toString();
            stderr += output;
            console.error(`[${scriptPath}] ERROR: ${output.trim()}`);
          });

          child.on('close', (code: number) => {
            console.log(`[${scriptPath}] Process completed with exit code: ${code}`);
            if (code === 0) {
              resolve({ stdout, stderr });
            } else {
              reject(new Error(`Script ${scriptPath} exited with code ${code}. Stderr: ${stderr}`));
            }
          });

          child.on('error', (error: Error) => {
            console.error(`[${scriptPath}] Process error:`, error);
            reject(error);
          });
        });
      };

      console.log('📋 All prerequisite checks passed. Starting script execution...');

      // Run the scripts in sequence
      console.log('📝 Step 1/3: Importing CSV data...');
      console.log(`📄 Using CSV file: ${csvFile}`);
      const importResult = await runScript('scripts/upload-csv-messages.js', [csvFile]);
      console.log('✅ Step 1 completed: CSV import');
      console.log('📊 Step 1 stdout length:', importResult.stdout.length);
      console.log('📊 Step 1 stderr length:', importResult.stderr.length);

      console.log('🔐 Step 2/3: Encrypting imported messages...');
      const encryptResult = await runScript('scripts/encrypt-imported-messages.js');
      console.log('✅ Step 2 completed: Message encryption');
      console.log('📊 Step 2 stdout length:', encryptResult.stdout.length);
      console.log('📊 Step 2 stderr length:', encryptResult.stderr.length);

      console.log('📦 Step 3/3: Migrating to messages table...');
      const migrateResult = await runScript('scripts/migrate-imported-to-messages.js');
      console.log('✅ Step 3 completed: Message migration');
      console.log('📊 Step 3 stdout length:', migrateResult.stdout.length);
      console.log('📊 Step 3 stderr length:', migrateResult.stderr.length);

      console.log('🎉 All steps completed successfully! Message import utility finished.');

      res.json({
        success: true,
        message: 'Message import process completed successfully',
        details: {
          step1: 'CSV data imported from ' + csvFile,
          step2: 'Messages encrypted and secured',
          step3: 'Messages migrated to main messages table'
        },
        logs: {
          importOutput: importResult.stdout,
          encryptOutput: encryptResult.stdout,
          migrateOutput: migrateResult.stdout
        }
      });

    } catch (error: any) {
      console.error('❌ MESSAGE IMPORT UTILITY FAILED');
      console.error('❌ Error Type:', error.constructor.name);
      console.error('❌ Error Message:', error.message);
      console.error('❌ Error Code:', error.code);
      console.error('❌ Error Stack:', error.stack);

      // Log additional context
      console.error('❌ Process Info:', {
        cwd: process.cwd(),
        nodeVersion: process.version,
        platform: process.platform
      });

      // Return detailed error information
      const errorResponse = {
        success: false,
        error: error.message || 'Import process failed',
        errorType: error.constructor.name,
        errorCode: error.code || null,
        timestamp: new Date().toISOString(),
        details: {
          message: 'Check server console for complete error details',
          cwd: process.cwd(),
          nodeVersion: process.version
        }
      };

      // Log the full response that will be sent
      console.error('❌ FULL ERROR RESPONSE:', JSON.stringify(errorResponse, null, 2));

      res.status(500).json(errorResponse);
    }
  });

  console.log('✅ Route registration completed successfully');
  return httpServer;
}

// Export function to get current logging level (for use in webhooks)
export function getMessageLoggingLevel(): string {
  // Check routes.ts for runtime override
  // Need to dynamically import routes to get the runtimeMessageLoggingLevel
  // This is a bit of a circular dependency, but necessary for webhooks to access runtime overrides
  const routesModule = require('./routes'); // This should be dynamic if routes are truly dynamic
  // Since routesModule is not directly accessible here, we'll rely on the global or environment variable
  // A better approach would be to pass this as a config object or use a dedicated logger service
  return runtimeMessageLoggingLevel || process.env.MESSAGE_PROCESSING_LOGGING || 'Full';
}