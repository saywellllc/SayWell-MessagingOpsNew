/**
 * Message Ratio Emergency Switch
 * 
 * Prevents SMS loops by monitoring the ratio of outbound to inbound messages.
 * If outbound messages exceed 10x inbound messages in any 1-minute window,
 * the emergency switch trips and blocks all outbound SMS.
 */

import { storage } from '../storage.js';

interface MessageCount {
  timestamp: number;
  inbound: number;
  outbound: number;
}

class MessageRatioEmergencySwitch {
  private messageHistory: MessageCount[] = [];
  private emergencyStopActive = false;
  private lastResetTime = Date.now();
  
  // Constants
  private readonly WINDOW_SIZE_MS = 60 * 1000; // 1 minute
  private readonly RATIO_THRESHOLD = 10; // 10:1 outbound to inbound ratio
  private readonly RESET_DELAY_MS = 5 * 60 * 1000; // 5 minutes before auto-reset
  
  /**
   * Record an outbound message attempt (called right before Twilio API call)
   */
  recordOutboundMessage(): void {
    this.updateCounts(0, 1);
  }
  
  /**
   * Record an inbound message (called when webhook receives message)
   */
  recordInboundMessage(): void {
    this.updateCounts(1, 0);
  }
  
  /**
   * Check if outbound messages should be blocked
   */
  shouldBlockOutbound(): boolean {
    this.cleanOldEntries();
    
    // Auto-reset after delay if emergency was triggered
    if (this.emergencyStopActive && Date.now() - this.lastResetTime > this.RESET_DELAY_MS) {
      console.log('🔄 MessageRatioEmergencySwitch: Auto-resetting after delay');
      this.emergencyStopActive = false;
    }
    
    if (this.emergencyStopActive) {
      return true;
    }
    
    // Calculate current ratio
    const totalInbound = this.messageHistory.reduce((sum, entry) => sum + entry.inbound, 0);
    const totalOutbound = this.messageHistory.reduce((sum, entry) => sum + entry.outbound, 0);
    
    // Avoid division by zero - if no inbound messages, allow up to 10 outbound
    if (totalInbound === 0) {
      if (totalOutbound >= 10) {
        this.triggerEmergencyStop('No inbound messages, excessive outbound detected');
        return true;
      }
      return false;
    }
    
    const ratio = totalOutbound / totalInbound;
    
    if (ratio > this.RATIO_THRESHOLD) {
      this.triggerEmergencyStop(`Message ratio exceeded: ${ratio.toFixed(1)}:1 (threshold: ${this.RATIO_THRESHOLD}:1)`);
      return true;
    }
    
    return false;
  }
  
  /**
   * Manually reset the emergency switch (admin function)
   */
  manualReset(): void {
    console.log('🔧 MessageRatioEmergencySwitch: Manual reset triggered');
    this.emergencyStopActive = false;
    this.messageHistory = [];
    this.lastResetTime = Date.now();
  }
  
  /**
   * Get current status for monitoring
   */
  getStatus(): {
    emergencyStopActive: boolean;
    currentRatio: number;
    windowStats: { inbound: number; outbound: number };
    lastTriggerTime: number | null;
  } {
    this.cleanOldEntries();
    
    const totalInbound = this.messageHistory.reduce((sum, entry) => sum + entry.inbound, 0);
    const totalOutbound = this.messageHistory.reduce((sum, entry) => sum + entry.outbound, 0);
    const currentRatio = totalInbound > 0 ? totalOutbound / totalInbound : totalOutbound;
    
    return {
      emergencyStopActive: this.emergencyStopActive,
      currentRatio,
      windowStats: { inbound: totalInbound, outbound: totalOutbound },
      lastTriggerTime: this.emergencyStopActive ? this.lastResetTime : null
    };
  }
  
  private updateCounts(inboundDelta: number, outboundDelta: number): void {
    const now = Date.now();
    
    // Add new entry
    this.messageHistory.push({
      timestamp: now,
      inbound: inboundDelta,
      outbound: outboundDelta
    });
    
    this.cleanOldEntries();
  }
  
  private cleanOldEntries(): void {
    const cutoff = Date.now() - this.WINDOW_SIZE_MS;
    this.messageHistory = this.messageHistory.filter(entry => entry.timestamp > cutoff);
  }
  
  private triggerEmergencyStop(reason: string): void {
    console.error(`🚨 MessageRatioEmergencySwitch: EMERGENCY STOP TRIGGERED - ${reason}`);
    console.error('🛑 All outbound SMS blocked until manual reset or auto-reset delay');
    
    this.emergencyStopActive = true;
    this.lastResetTime = Date.now();
    
    // Log to database for audit trail
    this.logEmergencyStop(reason).catch(err => 
      console.error('Failed to log emergency stop:', err)
    );
  }
  
  private async logEmergencyStop(reason: string): Promise<void> {
    try {
      const status = this.getStatus();
      
      // Log to console for now (audit log table doesn't exist yet)
      console.log('📝 Emergency stop event:', {
        reason,
        ratio: status.currentRatio,
        windowStats: status.windowStats,
        timestamp: new Date().toISOString()
      });
      
    } catch (error) {
      console.error('Failed to log emergency stop:', error);
    }
  }
}

// Export singleton instance
export const messageRatioEmergencySwitch = new MessageRatioEmergencySwitch();