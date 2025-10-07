import type { Request, Response } from 'express';
import { twilioService } from '../services/twilio';
import openaiService from '../services/openai';
import { blockedTopicsService } from '../services/blockedTopics';
import { encryptionService } from '../services/encryption';
import { deterministicEncryptionService } from '../services/deterministicEncryption';
import { secureApprovalService } from '../services/approvalService';
import { welcomeMessageService } from '../services/welcomeMessage';
import { messageRatioEmergencySwitch } from '../services/messageRatioEmergencySwitch';
import { storage } from '../storage';
import { moderateMessage } from '../routes';

/**
 * Complete SMS webhook handler for Twilio integration
 * Handles incoming SMS messages with AI moderation and TalkBack mode
 */
export async function handleSMSWebhook(req: Request, res: Response) {
  const timestamp = new Date().toISOString();

  console.log('\n🔥 SMS WEBHOOK HIT! 🔥');
  console.log('Method:', req.method);
  console.log('URL:', req.originalUrl);
  console.log('User-Agent:', req.headers['user-agent']);
  console.log('Has Twilio Signature:', !!req.headers['x-twilio-signature']);
  console.log('Body:', JSON.stringify(req.body, null, 2));

  try {
    // Safety check: Only process if this looks like a real SMS/MMS webhook
    const { Body, From, To, NumMedia } = req.body;
    const hasMedia = NumMedia && parseInt(NumMedia, 10) > 0;

    if ((!Body && !hasMedia) || !From || !To) {
      console.log('⚠️ Webhook missing required SMS/MMS fields - ignoring (likely a test/health check)');
      res.set('Content-Type', 'text/xml');
      return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }

    // Additional safety: Check if this is from a real phone number format
    if (!From.match(/^\+?[1-9]\d{10,14}$/) && !From.match(/^\d{10,15}$/)) {
      console.log('⚠️ Invalid phone number format - ignoring');
      res.set('Content-Type', 'text/xml');
      return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }

    // Simple rule: Only TalkBack for requests with Twilio signatures (real SMS)
    const hasValidTwilioSignature = !!req.headers['x-twilio-signature'];

    if (!hasValidTwilioSignature) {
      console.log('⚠️ No Twilio signature - processing message but no TalkBack responses');
    }

    const shouldSkipTalkBack = !hasValidTwilioSignature;
    // Validate Twilio webhook signature for security
    const twilioSignature = req.headers['x-twilio-signature'] as string;
    // Force HTTPS for signature validation (Replit always uses HTTPS externally)
    const url = `https://${req.get('host')}${req.originalUrl}`;

    console.log('🔐 Validating signature...');
    console.log('Signature:', twilioSignature);
    console.log('URL for validation:', url);

    if (twilioSignature) {
      if (!twilioService.validateWebhookSignature(twilioSignature, url, req.body)) {
        console.error('❌ Invalid Twilio webhook signature');
        res.set('Content-Type', 'text/xml');
        return res.status(403).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
      }
      console.log('✅ Twilio webhook signature validated');
    } else {
      console.log('⚠️ No Twilio signature found - allowing for testing/forwarding');
    }

    console.log('✅ Signature validation passed');

    // Parse incoming SMS/MMS data
    const { from, to, message, messageSid, numMedia, mediaUrls, mediaTypes } = twilioService.parseWebhookData(req.body);


    const isMMSMessage = numMedia > 0;
    console.log(`📱 Message type: ${isMMSMessage ? 'MMS' : 'SMS'}`);
    if (isMMSMessage) {
      console.log(`📸 Media count: ${numMedia}`);
      console.log(`📷 Media URLs: ${mediaUrls.join(', ')}`);
      console.log(`🎭 Media types: ${mediaTypes.join(', ')}`);
    }

    // Check message processing logging level (supports runtime changes)
    const { getMessageLoggingLevel } = require('../routes');
    const messageLoggingLevel = getMessageLoggingLevel();
    
    if (messageLoggingLevel === 'Full') {
      console.log(`\n=== INCOMING ${isMMSMessage ? 'MMS' : 'SMS'} MESSAGE ===`);
      console.log(`Time: ${timestamp}`);
      console.log(`From: ${from}`);
      console.log(`To: ${to} (Twilio Proxy)`);
      console.log(`Message: "${message}"`);
      console.log(`Twilio SID: ${messageSid}`);
      console.log(`============================\n`);
    } else if (messageLoggingLevel === 'Light') {
      // Log only encrypted phone numbers for privacy
      const encryptedFrom = deterministicEncryptionService.encryptDeterministic(from);
      const encryptedTo = deterministicEncryptionService.encryptDeterministic(to);
      console.log(`📨 Message processed: ${encryptedFrom} → ${encryptedTo}`);
    }
    // 'None' level logs nothing here (errors will still be logged)

    // PRIVACY: Schedule automatic redaction of message body from Twilio's systems
    // This happens after webhook processing to ensure immediate redaction doesn't interfere
    twilioService.scheduleAutomaticRedaction(messageSid, message);

    // EMERGENCY SWITCH: Record inbound message for ratio tracking
    messageRatioEmergencySwitch.recordInboundMessage();

    // Step 1: START command functionality removed - relationships must be created through admin panel

    // Step 1.4: Check if this is a test redaction command (only from 8275)
    if (message.trim() === 'TEST_REDACT' && from.includes('8275')) {
      console.log(`🧪 TEST REDACTION TRIGGER: Received from ${from} with SID: ${messageSid}`);

      try {
        // Schedule delayed redaction (non-blocking)
        twilioService.scheduleDelayedRedaction(messageSid, from);

        await twilioService.sendSMS(from, `SayWell Test: Delayed redaction scheduled for 5 seconds. Results coming soon...`);
        console.log(`📱 Sent scheduling confirmation to ${from}`);

        res.set('Content-Type', 'text/xml');
        return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
      } catch (error) {
        console.error('❌ Error scheduling redaction test:', error);
        await twilioService.sendSMS(from, `SayWell Test: Error scheduling redaction test`);
        res.set('Content-Type', 'text/xml');
        return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
      }
    }

    // Step 1.5: Check if this is a "Z" approval confirmation
    if (message.trim().toLowerCase() === 'z') {
      console.log(`🔍 APPROVAL CHECK: Message is "Z" - processing approval from ${from}`);

      try {
        const approvalResult = await secureApprovalService.processZApproval(from);

        if (approvalResult.success) {
          console.log(`🎉 APPROVAL SUCCESS: ${approvalResult.message}`);
        } else {
          console.log(`❌ APPROVAL FAILED: ${approvalResult.message}`);
        }

        res.set('Content-Type', 'text/xml');
        return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
      } catch (error) {
        console.error('❌ Error processing Z approval:', error);
        await twilioService.sendSMS(from, `SayWell: Error processing approval. Please try again.`);
        res.set('Content-Type', 'text/xml');
        return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
      }
    } else {
      // Only invalidate pending approvals if this user has them AND this is a real message attempt
      // Don't invalidate for things like "start" commands or other system interactions
      const encryptedFrom = deterministicEncryptionService.encryptDeterministic(from);
      const pendingApprovals = await storage.getPendingApprovalsByPhone(encryptedFrom);
      const validPendingApprovals = pendingApprovals.filter(approval =>
        approval.status === 'pending' && new Date() <= approval.expiresAt
      );

      if (validPendingApprovals.length > 0) {
        console.log(`⚠️ INTERLEAVE CHECK: ${from} has ${validPendingApprovals.length} pending approvals but sent non-Z message: "${message}"`);

        // Only invalidate if this looks like a real message attempt (not system commands)
        const isSystemCommand = message.trim().toLowerCase().match(/^(start|stop|help|unsubscribe)/);

        if (!isSystemCommand) {
          console.log(`❌ INVALIDATING APPROVALS: ${from} sent real message while having pending approvals`);
          await secureApprovalService.invalidatePendingApprovals(from);
        } else {
          console.log(`✅ KEEPING APPROVALS: ${from} sent system command, not invalidating pending approvals`);
        }
      }
    }

    // Step 1: Find the relationship using Twilio proxy number
    console.log(`🔍 RELATIONSHIP LOOKUP: Finding relationship for Twilio number ${to}`);
    console.log(`📞 Incoming message from: ${from}`);

    const relationship = await storage.getRelationshipByProxyNumber(to, from);

    if (!relationship) {
      console.error(`❌ No active relationship found for Twilio number ${to} with incoming phone ${from}`);

      // Check if the "from" number is a Twilio number to prevent sending error messages to ourselves
      const twilioNumbers = [process.env.TWILIO_PHONE_NUMBER, to]; // Include both the main Twilio number and the proxy number
      const isTwilioNumber = twilioNumbers.some(num => num && (from === num || from.replace(/\D/g, '') === num?.replace(/\D/g, '')));

      if (isTwilioNumber) {
        console.log(`⚠️ SKIPPING ERROR MESSAGE: ${from} appears to be a Twilio number - not sending error message to prevent loops`);
      } else {
        console.log(`🚨 SENDING ERROR MESSAGE TO ${from}`);

        // Send error message to unconfigured phone number
        try {
          const smsResult = await twilioService.sendSMS(
            from,
            'This phone number is not currently configured in a relationship. Contact support@justsaywell.com if you believe you have received this message in error.'
          );

          console.log(`📱 SMS Send Result:`, smsResult);

          if (smsResult.success) {
            console.log(`✅ Successfully sent error message to unconfigured phone number: ${from}`);
          } else {
            console.error(`❌ Failed to send error message: ${smsResult.error}`);
          }
        } catch (error) {
          console.error(`❌ Exception sending error message:`, error);
        }
      }

      console.log(`🔄 Returning 200 OK with empty TwiML response`);
      res.set('Content-Type', 'text/xml');
      return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }

    console.log(`✅ Selected relationship ID: ${relationship.id}`);
    console.log(`✅ Relationship details: TalkBack=${relationship.isTalkBackMode}, Notes="${relationship.notes}"`);

    // Step 2: Determine sender and recipient
    const parentAPhone = relationship.parentAPhone; // Already decrypted in MemStorage
    const parentBPhone = relationship.parentBPhone !== "TALKBACK" ? relationship.parentBPhone : null;

    console.log(`📱 Relationship phone numbers:`);
    console.log(`   Parent A: "${parentAPhone}"`);
    console.log(`   Parent B: "${parentBPhone}"`);
    console.log(`   Incoming from: "${from}"`);

    // Direct E.164 comparison - both stored and incoming numbers should be in +1XXXXXXXXXX format
    console.log(`📱 Direct E.164 comparison:`);
    console.log(`   Parent A: "${parentAPhone}"`);
    console.log(`   Parent B: "${parentBPhone}"`);
    console.log(`   Incoming: "${from}"`);

    let senderRole: 'parent_a' | 'parent_b';
    let recipientPhone: string;

    if (from === parentAPhone) {
      senderRole = 'parent_a';
      recipientPhone = parentBPhone || 'TALKBACK';
      console.log(`✅ MATCH: Sender is Parent A`);
    } else if (parentBPhone && from === parentBPhone) {
      senderRole = 'parent_b';
      recipientPhone = parentAPhone;
      console.log(`✅ MATCH: Sender is Parent B`);
    } else {
      console.error(`❌ NO MATCH: Message from unknown number in relationship`);
      console.error(`   Direct E.164 comparisons:`);
      console.error(`     "${from}" === "${parentAPhone}" ? ${from === parentAPhone}`);
      console.error(`     "${from}" === "${parentBPhone}" ? ${from === parentBPhone}`);

      // Check if the "from" number is a Twilio number to prevent sending error messages to ourselves
      const twilioNumbers = [process.env.TWILIO_PHONE_NUMBER, to]; // Include both the main Twilio number and the proxy number
      const isTwilioNumber = twilioNumbers.some(num => num && (from === num || from.replace(/\D/g, '') === num?.replace(/\D/g, '')));

      if (isTwilioNumber) {
        console.log(`⚠️ SKIPPING ERROR MESSAGE: ${from} appears to be a Twilio number - not sending error message to prevent loops`);
      } else {
        // Send error message to phone number not configured in this relationship
        await twilioService.sendSMS(
          from,
          'This phone number is not currently configured in a relationship. Contact support@justsaywell.com if you believe you have received this message in error.'
        );

        console.log(`📱 Sent error message to unconfigured phone number: ${from}`);
      }

      res.set('Content-Type', 'text/xml');
      return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }

    console.log(`👤 Sender: ${senderRole} (${from})`);
    console.log(`📧 Recipient: ${recipientPhone}`);

    // Step 2.5: Check for Twilio opt-out commands (stop, start, help)
    // Only catch standalone commands, not "start phone1 phone2" format
    const messageText = message.trim().toLowerCase();
    const isStandaloneOptOut = ['stop', 'help'].includes(messageText) ||
                              (messageText === 'start' && !message.trim().includes(' '));

    if (isStandaloneOptOut) {
      console.log(`🛑 TWILIO OPT-OUT DETECTED: Message "${message}" is a Twilio opt-out command`);

      // Log the opt-out message to database but don't forward it
      try {
        await storage.createMessage({
          relationshipId: relationship.id,
          fromPhone: from,
          toPhone: recipientPhone,
          originalMessage: message,
          finalMessage: `[OPT-OUT: ${messageText}] ${message}`,
          moderationAction: 'pass',
          twilioMessageId: messageSid,
        });
        console.log(`💾 OPT-OUT LOGGED: Message logged to database without forwarding`);
      } catch (logError) {
        console.error('❌ Error logging opt-out message:', logError);
      }

      // If user sends "stop", notify admin (but skip test messages)
      if (messageText === 'stop' && !messageSid.startsWith('TEST')) {
        console.log(`🚨 STOP COMMAND: Notifying admin at 470-827-8275`);
        try {
          const adminMessage = `User ${from} just messaged Stop`;
          await twilioService.sendSMS('+14708278275', adminMessage);
          console.log(`✅ STOP NOTIFICATION: Admin notification sent successfully`);
        } catch (adminNotifyError) {
          console.error('❌ Error sending stop notification to admin:', adminNotifyError);
        }
      } else if (messageText === 'stop' && messageSid.startsWith('TEST')) {
        console.log(`🧪 TEST STOP COMMAND: Skipping admin notification for test message`);
      }

      // Return without processing the message further
      console.log(`🔄 OPT-OUT HANDLED: Returning without forwarding message`);
      res.set('Content-Type', 'text/xml');
      return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }

    // Step 3: Use the same moderation logic as the UI simulator for consistency
    console.log(`🤖 AI MODERATION: Using same logic as UI simulator for consistency`);

    // Get user context for AI moderation (blocked topics, children, moderation settings)
      let userContext;
      try {
        // Find the relationship to get consolidated context for both parents
        const allRelationships = await storage.getActiveRelationships();
        const matchedRelationship = allRelationships.find(rel => rel.id === relationship.id);

        if (matchedRelationship) {
          console.log(`🔄 Found relationship ${relationship.id} - getting consolidated context`);
          const relationshipContext = await blockedTopicsService.getRelationshipContext(relationship.id);

          // Get moderation settings using the relationship's phone numbers directly
          const senderSettings = await storage.getOrCreateModerationSettings(from);
          const recipientPhoneForSettings = relationship.parentBPhone === 'TALKBACK' ? relationship.parentAPhone : relationship.parentBPhone;
          const recipientSettings = await storage.getOrCreateModerationSettings(recipientPhoneForSettings);

          // Combine settings: most restrictive wins (except tone which is sender-specific)
          const combinedSettings = {
            focusChildrenOnly: senderSettings.focusChildrenOnly || recipientSettings.focusChildrenOnly,
            allowPersonalRelationship: senderSettings.allowPersonalRelationship && recipientSettings.allowPersonalRelationship,
            profanitySetting: senderSettings.profanitySetting === 'dont-allow' || recipientSettings.profanitySetting === 'dont-allow'
              ? 'dont-allow'
              : 'allow-non-targeting',
            profanityStrictness: senderSettings.profanityStrictness === 'avoid-all' || recipientSettings.profanityStrictness === 'avoid-all'
              ? 'avoid-all'
              : 'block-severe'
          };

          // Map children to the exact format OpenAI expects (name, age, and nickname)
          // relationshipContext.children comes from getUserChildren which returns {id, name, age, nickname}
          const mappedChildren = relationshipContext.children.map(child => {
            console.log('🔍 Mapping individual child:', child);
            return {
              name: child.name || 'Unknown',
              age: child.age ?? 0,
              nickname: child.nickname || null
            };
          });

          // Map blocked topics to ensure proper format
          const mappedTopics = relationshipContext.blockedTopics.map(topic => ({
            topic_title: topic.topic_title || topic.topicName,
            topic_description: topic.topic_description || topic.topicDescription || topic.topic_title || topic.topicName,
            severity_level: topic.severity_level || topic.severity
          }));

          console.log(`🔍 Mapped children for OpenAI (${mappedChildren.length}):`, mappedChildren);
          console.log(`🔍 Mapped topics for OpenAI (${mappedTopics.length}):`, mappedTopics);

          userContext = {
            blockedTopics: mappedTopics, // Use properly mapped topics
            children: mappedChildren, // Use properly mapped children
            senderModerationSettings: {
              focusChildrenOnly: senderSettings.focusChildrenOnly,
              allowPersonalRelationship: senderSettings.allowPersonalRelationship,
              profanitySetting: senderSettings.profanitySetting,
              profanityStrictness: senderSettings.profanityStrictness,
              kindnessSetting: senderSettings.kindnessSetting
            },
            combinedModerationSettings: combinedSettings
          };

          console.log(`🔄 Using consolidated relationship context for relationship ${relationship.id}: ${relationshipContext.blockedTopics.length} topics, ${mappedChildren.length} children`);
          console.log(`🔍 Children mapped for OpenAI:`, mappedChildren);
          console.log(`🔍 Moderation settings:`, {
            sender: userContext.senderModerationSettings,
            combined: userContext.combinedModerationSettings
          });
        } else {
          console.log(`⚠️  Fallback: No matched relationship found, using empty context`);
          userContext = {
            blockedTopics: [],
            children: [],
            senderModerationSettings: {
              focusChildrenOnly: false,
              allowPersonalRelationship: true,
              profanitySetting: 'dont-allow',
              profanityStrictness: 'avoid-all',
              kindnessSetting: 'nice'
            },
            combinedModerationSettings: {
              focusChildrenOnly: false,
              allowPersonalRelationship: true,
              profanitySetting: 'dont-allow',
              profanityStrictness: 'avoid-all'
            }
          };
        }
      } catch (error) {
        console.error('Error getting user context:', error);

        // Even in error case, try to get sender's moderation settings for their tone preference
        try {
          const senderSettings = await storage.getOrCreateModerationSettings(from);
          userContext = {
            blockedTopics: [],
            children: [],
            senderModerationSettings: {
              focusChildrenOnly: senderSettings.focusChildrenOnly,
              allowPersonalRelationship: senderSettings.allowPersonalRelationship,
              profanitySetting: senderSettings.profanitySetting,
              profanityStrictness: senderSettings.profanityStrictness,
              kindnessSetting: senderSettings.kindnessSetting // Preserve sender's tone preference
            },
            combinedModerationSettings: {
              focusChildrenOnly: senderSettings.focusChildrenOnly,
              allowPersonalRelationship: senderSettings.allowPersonalRelationship,
              profanitySetting: senderSettings.profanitySetting,
              profanityStrictness: senderSettings.profanityStrictness
            }
          };
        } catch (settingsError) {
          // Complete fallback - use defaults
          console.error('Could not retrieve sender settings:', settingsError);
          userContext = {
            blockedTopics: [],
            children: [],
            senderModerationSettings: {
              focusChildrenOnly: false,
              allowPersonalRelationship: true,
              profanitySetting: 'dont-allow',
              profanityStrictness: 'avoid-all',
              kindnessSetting: 'nice'
            },
            combinedModerationSettings: {
              focusChildrenOnly: false,
              allowPersonalRelationship: true,
              profanitySetting: 'dont-allow',
              profanityStrictness: 'avoid-all'
            }
          };
        }
      }

    // Call the same moderation function that the UI uses
    // Pass the userContext with the full structure including moderation settings
    const moderationResult = await moderateMessage(message, from, relationship.id, userContext);

    console.log(`🎯 Moderation result: ${moderationResult.action} - ${moderationResult.reason}`);

    // Step 4.5: Check media preferences for MMS messages
    let shouldBlockMedia = false;
    let mediaBlockedReason = '';

    if (isMMSMessage && moderationResult.action !== 'block') {
      console.log(`📸 MMS MEDIA CHECK: Checking recipient's media preferences`);

      // Get or create user profile for recipient
      let recipientProfile = await storage.getUserProfile(recipientPhone === 'TALKBACK' ? parentAPhone : recipientPhone);

      if (!recipientProfile) {
        console.log(`🆕 CREATING USER PROFILE: No profile exists for ${recipientPhone === 'TALKBACK' ? parentAPhone : recipientPhone}, creating with default settings`);
        recipientProfile = await storage.createUserProfile({
          phoneNumber: recipientPhone === 'TALKBACK' ? parentAPhone : recipientPhone,
          acceptsMediaContent: true, // Default to accepting media
          displayName: null
        });
      }

      console.log(`📱 RECIPIENT MEDIA PREFERENCE: ${recipientProfile.acceptsMediaContent ? 'ACCEPTS' : 'BLOCKS'} media content`);

      if (!recipientProfile.acceptsMediaContent) {
        shouldBlockMedia = true;
        mediaBlockedReason = 'The recipient has chosen not to receive photos, videos, or audio messages.';
        console.log(`⛔ MEDIA BLOCKED: Recipient does not accept media content`);
      }
    }

    // Step 5: Handle moderation result
    if (moderationResult.action === 'block') {
      // Store in blocked_messages table for legal compliance (no sender linkage)
      await storage.createBlockedMessage({
        blockedDate: new Date().toISOString().split('T')[0], // Date only (YYYY-MM-DD)
        attemptedMessage: message,
        moderationType: 'block',
        suggestedRewrite: null,
        wasAccepted: false
      });

      // Send notification to sender only
      await twilioService.sendSMS(
        from,
        `SayWell: Your message was not delivered. ${moderationResult.reason}`
      );

      console.log(`🚫 Message blocked and sender notified`);

    } else if (moderationResult.action === 'rewrite') {
      // Store in blocked_messages table for legal compliance (no sender linkage)
      await storage.createBlockedMessage({
        blockedDate: new Date().toISOString().split('T')[0], // Date only (YYYY-MM-DD)
        attemptedMessage: message,
        moderationType: 'block_with_rewrite',
        suggestedRewrite: moderationResult.finalMessage || moderationResult.suggestedRewrite || message,
        wasAccepted: false // Will be updated if approved
      });

      // Store message in database with rewrite status
      const storedMessage = await storage.createMessage({
        relationshipId: relationship.id,
        fromPhone: from,
        toPhone: recipientPhone,
        originalMessage: '~not saved~', // Don't save original for privacy
        finalMessage: moderationResult.finalMessage || moderationResult.suggestedRewrite || message,
        moderationAction: 'rewrite',
        twilioMessageId: messageSid
      });

      console.log(`💾 Message stored with ID: ${storedMessage.id} - awaiting approval`);

      // SECURE APPROVAL WORKFLOW - No message sent without explicit human approval
      console.log(`🔐 SECURE APPROVAL: Message requires approval before sending`);

      // Create pending approval with immutable suggested text and message ID
      const { approvalId, approvalToken } = await secureApprovalService.createPendingApproval(
        relationship.id,
        from,
        recipientPhone,
        message,
        moderationResult.finalMessage || moderationResult.suggestedRewrite || message,
        moderationResult.reason,
        storedMessage.id // Pass the message ID to link approval to message
      );

      // Send approval request to sender (no message sent to recipient yet)
      await secureApprovalService.sendApprovalRequest(
        from,
        message,
        moderationResult.finalMessage || moderationResult.suggestedRewrite || message,
        approvalToken
      );

      console.log(`📱 APPROVAL REQUIRED: Sent approval request to sender (approval ID: ${approvalId})`);
      console.log(`🛡️ LEGAL PROTECTION: No message sent to recipient until explicit approval`);

    } else {
      // Handle message and media forwarding based on preferences
      if (recipientPhone !== 'TALKBACK') {
        if (shouldBlockMedia && isMMSMessage) {
          // Block media but allow text if present
          if (message.trim()) {
            await twilioService.sendSMS(recipientPhone, message);
            console.log(`✅ Text message passed through to ${recipientPhone} (media blocked by preference)`);
          }

          // Notify sender about blocked media
          await twilioService.sendSMS(
            from,
            `SayWell: Your message was delivered, but photos/videos were not sent. ${mediaBlockedReason}`
          );
          console.log(`📸 MEDIA BLOCKED: Sender notified about blocked media`);

        } else if (isMMSMessage) {
          // Forward media using our proxy URLs so recipients can actually access them
          const mediaMessage = message.trim() || 'Shared media';

          // Convert Twilio URLs to our proxy URLs that don't require authentication
          const proxyUrls = twilioService.convertToProxyUrls(mediaUrls);

          // Send message with accessible media links
          let fullMessage = mediaMessage;
          if (proxyUrls.length > 0) {
            fullMessage += `\n\nMedia files:`;
            proxyUrls.forEach((url, index) => {
              fullMessage += `\n${url}`;
            });
          }

          await twilioService.sendSMS(recipientPhone, fullMessage);
          console.log(`📸 MMS forwarded to ${recipientPhone} with ${proxyUrls.length} accessible media links`);

        } else {
          // Regular SMS message
          await twilioService.sendSMS(recipientPhone, message);
          console.log(`✅ Message passed through to ${recipientPhone}`);
        }
      }
    }

    // Step 6: Handle TalkBack mode (AI Parent B) - only for genuine messages from real users
    console.log(`🔍 TALKBACK CHECK: isTalkBackMode=${relationship.isTalkBackMode}, senderRole=${senderRole}, moderationAction=${moderationResult.action}, shouldSkipTalkBack=${shouldSkipTalkBack}`);

    if (relationship.isTalkBackMode &&
        senderRole === 'parent_a' &&
        moderationResult.action === 'pass' &&
        !shouldSkipTalkBack) {
      console.log(`🤖 TALKBACK MODE: Generating AI Parent B response`);

      // Get conversation history for context
      let conversationHistory: string[] = [];
      try {
        const recentMessages = await storage.getMessagesByRelationship(relationship.id);

        conversationHistory = recentMessages.slice(-10).map(msg => {
          // Handle potential decryption issues gracefully
          const senderLabel = msg.fromPhone === parentAPhone ? 'Parent A' : 'Parent B';
          return `${senderLabel}: ${msg.finalMessage || msg.originalMessage || '[message content unavailable]'}`;
        }).reverse();

        console.log(`💬 Conversation context: ${conversationHistory.length} recent messages from last hour`);
      } catch (error) {
        console.error('⚠️ Failed to load conversation history:', error);
        conversationHistory = [];
        console.log(`💬 Conversation context: 0 recent messages (history unavailable)`);
      }

      // Generate AI response - get context for TalkBack mode
      // Use the sender's specific moderation settings for tone
      const senderModerationSettings = userContext.senderModerationSettings;
      const aiResponse = await openaiService.generateTalkBackResponse(
        message, // Use original message since it passed moderation
        conversationHistory,
        senderModerationSettings // Pass sender's specific tone settings
      );

      // Send AI response immediately
      await twilioService.sendSMS(parentAPhone, aiResponse);
      console.log(`🤖 AI Parent B response sent: "${aiResponse}"`);
    }

    // Step 7: Store message in storage ONLY if actually sent (not pending approval)
    if (moderationResult.action !== 'rewrite') {
      await storage.createMessage({
        relationshipId: relationship.id,
        fromPhone: from,
        toPhone: recipientPhone,
        originalMessage: moderationResult.action === 'block' ? '~not saved~' :
                        (moderationResult.action === 'rewrite' && recipientPhone === 'TALKBACK') ? message :
                        (moderationResult.action === 'rewrite' ? '~not saved~' : message),
        finalMessage: moderationResult.action === 'pass' ? message : '', // Empty for blocked messages
        moderationAction: moderationResult.action,
        twilioMessageId: messageSid
      });

      console.log(`💾 Message stored in database with action: ${moderationResult.action}`);
    } else {
      console.log(`⏸️ Message NOT stored - pending approval required`);
    }

    // Respond to Twilio with proper TwiML XML
    res.set('Content-Type', 'text/xml');
    res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');

  } catch (error) {
    console.error('❌ SMS webhook processing failed:', error);
    res.set('Content-Type', 'text/xml');
    res.status(500).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  }
}