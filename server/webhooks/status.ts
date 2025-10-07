import type { Request, Response } from 'express';
import { twilioService } from '../services/twilio';
import { storage } from '../storage';

/**
 * Twilio message status callback webhook handler
 * Handles delivery status updates: queued, sent, delivered, failed, undelivered
 */
export async function handleStatusCallback(req: Request, res: Response) {
  const timestamp = new Date().toISOString();
  
  try {
    // Validate Twilio webhook signature for security (use same logic as SMS webhook)
    const twilioSignature = req.headers['x-twilio-signature'] as string;
    // Force HTTPS for signature validation (Replit always uses HTTPS externally)
    const url = `https://${req.get('host')}${req.originalUrl}`;
    
    console.log('🔐 Status callback signature validation...');
    console.log('Signature:', twilioSignature);
    console.log('URL for validation:', url);
    
    if (twilioSignature) {
      if (!twilioService.validateWebhookSignature(twilioSignature, url, req.body)) {
        console.error('❌ Invalid Twilio status callback signature');
        return res.status(403).send('Forbidden');
      }
      console.log('✅ Status callback signature validated');
    } else {
      console.log('⚠️ No signature found for status callback - allowing for development');
    }

    // Parse status callback data
    const statusData = twilioService.parseStatusCallbackData(req.body);
    
    console.log(`\n=== TWILIO MESSAGE STATUS UPDATE ===`);
    console.log(`Time: ${timestamp}`);
    console.log(`Message SID: ${statusData.messageSid}`);
    console.log(`Status: ${statusData.messageStatus}`);
    console.log(`To: ${statusData.to}`);
    console.log(`From: ${statusData.from}`);
    
    if (statusData.errorCode) {
      console.log(`❌ Error Code: ${statusData.errorCode}`);
      console.log(`❌ Error Message: ${statusData.errorMessage}`);
    }
    
    console.log(`====================================\n`);

    // Update message status in database
    try {
      await storage.updateMessageStatus(
        statusData.messageSid,
        statusData.messageStatus,
        statusData.errorCode,
        statusData.errorMessage
      );
      
      console.log(`💾 Message status updated in database`);
      
      // Log delivery analytics
      if (statusData.messageStatus === 'delivered') {
        console.log(`✅ MESSAGE DELIVERED: ${statusData.messageSid}`);
      } else if (statusData.messageStatus === 'failed' || statusData.messageStatus === 'undelivered') {
        console.log(`❌ MESSAGE FAILED: ${statusData.messageSid} - ${statusData.errorMessage}`);
      }
      
    } catch (dbError) {
      console.error('❌ Failed to update message status in database:', dbError);
      // Don't fail the webhook - Twilio expects 200 response
    }

    // Respond to Twilio
    res.status(200).send('OK');
    
  } catch (error) {
    console.error('❌ Status callback webhook processing failed:', error);
    res.status(500).send('Error processing status callback');
  }
}