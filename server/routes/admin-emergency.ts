/**
 * Admin routes for emergency controls
 */
import express from 'express';
import { messageRatioEmergencySwitch } from '../services/messageRatioEmergencySwitch.js';

const router = express.Router();

/**
 * Get emergency switch status
 */
router.get('/emergency-switch/status', (req, res) => {
  try {
    const status = messageRatioEmergencySwitch.getStatus();
    
    res.json({
      success: true,
      data: {
        ...status,
        description: 'Message Ratio Emergency Switch monitors outbound:inbound message ratios to prevent SMS loops'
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

/**
 * Manual reset of emergency switch (admin only)
 */
router.post('/emergency-switch/reset', (req, res) => {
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

export default router;