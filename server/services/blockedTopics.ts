import { storage } from '../storage';
import { encryptionService } from './encryption';

export interface BlockedTopic {
  id: number;
  user_id: number;
  topic_title: string;
  topic_description: string;
  severity_level: 'low' | 'medium' | 'high';
  created_at: Date;
}

export interface UserChild {
  id: number;
  user_id: number;
  name: string;
  age: number;
  created_at: Date;
}

export class BlockedTopicsService {
  /**
   * Get blocked topics for a user by phone number
   */
  async getUserBlockedTopics(phoneNumber: string): Promise<BlockedTopic[]> {
    try {
      // Use the storage interface to get blocked topics
      const topics = await storage.getUserBlockedTopics(phoneNumber);

      // Convert to the expected format
      return topics.map(topic => ({
        id: topic.id,
        user_id: 0, // placeholder since MemStorage doesn't track user_id this way
        topic_title: topic.topicName,
        topic_description: topic.topicDescription || '',
        severity_level: topic.severity as 'low' | 'medium' | 'high',
        created_at: topic.addedAt || new Date()
      }));
    } catch (error) {
      console.error('❌ Failed to get user blocked topics:', error);
      return [];
    }
  }

  /**
   * Get children for a user by phone number
   */
  async getUserChildren(phoneNumber: string): Promise<UserChild[]> {
    try {
      // Use the storage interface to get user children
      const children = await storage.getUserChildren(phoneNumber);

      // Convert to the expected format
      return children.map(child => ({
        id: child.id,
        user_id: 0, // placeholder since MemStorage doesn't track user_id this way
        name: child.childName,
        age: child.childAge || 0,
        created_at: child.addedAt || new Date()
      }));
    } catch (error) {
      console.error('❌ Failed to get user children:', error);
      return [];
    }
  }

  /**
   * Get consolidated blocked topics for both parents in a relationship
   */
  async getRelationshipBlockedTopics(relationshipId: number): Promise<BlockedTopic[]> {
    try {
      const topics = await storage.getRelationshipBlockedTopics(relationshipId);

      return topics.map(topic => ({
        id: topic.id,
        user_id: 0,
        topic_title: topic.topicName,
        topic_description: topic.topicDescription || '',
        severity_level: topic.severity as 'low' | 'medium' | 'high',
        created_at: topic.addedAt || new Date()
      }));
    } catch (error) {
      console.error('❌ Failed to get relationship blocked topics:', error);
      return [];
    }
  }

  /**
   * Get consolidated children for both parents in a relationship
   */
  async getRelationshipChildren(relationshipId: number): Promise<UserChild[]> {
    try {
      const children = await storage.getRelationshipChildren(relationshipId);

      return children.map(child => ({
        id: child.id,
        user_id: 0,
        name: child.childName,
        age: child.childAge || 0,
        created_at: child.addedAt || new Date()
      }));
    } catch (error) {
      console.error('❌ Failed to get relationship children:', error);
      return [];
    }
  }

  /**
   * Add blocked topic for a user
   */
  async addUserBlockedTopic(
    phoneNumber: string,
    topicTitle: string,
    topicDescription: string,
    severityLevel: 'low' | 'medium' | 'high'
  ): Promise<BlockedTopic | null> {
    try {
      const topic = await storage.createUserBlockedTopic({
        parentPhone: phoneNumber,
        topicName: topicTitle,
        topicDescription,
        severity: severityLevel,
        isActive: true
      });

      return {
        id: topic.id,
        user_id: 0,
        topic_title: topic.topicName,
        topic_description: topic.topicDescription || '',
        severity_level: topic.severity as 'low' | 'medium' | 'high',
        created_at: topic.addedAt || new Date()
      };
    } catch (error) {
      console.error('❌ Failed to add blocked topic:', error);
      return null;
    }
  }

  /**
   * Remove blocked topic
   */
  async removeUserBlockedTopic(topicId: number): Promise<boolean> {
    try {
      await storage.deleteUserBlockedTopic(topicId);
      return true;
    } catch (error) {
      console.error('❌ Failed to remove blocked topic:', error);
      return false;
    }
  }

  /**
   * Add child for a user
   */
  async addUserChild(
    phoneNumber: string,
    name: string,
    age: number
  ): Promise<UserChild | null> {
    try {
      const child = await storage.createUserChild({
        parentPhone: phoneNumber,
        childName: name,
        childAge: age,
        isActive: true
      });

      return {
        id: child.id,
        user_id: 0,
        name: child.childName,
        age: child.childAge || 0,
        created_at: child.addedAt || new Date()
      };
    } catch (error) {
      console.error('❌ Failed to add user child:', error);
      return null;
    }
  }

  /**
   * Remove child
   */
  async removeUserChild(childId: number): Promise<boolean> {
    try {
      await storage.deleteUserChild(childId);
      return true;
    } catch (error) {
      console.error('❌ Failed to remove user child:', error);
      return false;
    }
  }

  /**
   * Get user ID by phone number (placeholder for MemStorage compatibility)
   */
  async getUserIdByPhone(phoneNumber: string): Promise<number | null> {
    // Since we're using MemStorage, we'll use a simple hash of the phone number as ID
    // This is temporary until the database schema is properly aligned
    const simpleHash = phoneNumber.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return simpleHash % 1000000; // Keep it reasonable
  }

  /**
   * Get complete user context for moderation (legacy - individual user)
   */
  async getUserContext(phoneNumber: string): Promise<{
    blockedTopics: BlockedTopic[];
    children: UserChild[];
  }> {
    const [blockedTopics, children] = await Promise.all([
      this.getUserBlockedTopics(phoneNumber),
      this.getUserChildren(phoneNumber)
    ]);

    return { blockedTopics, children };
  }

  /**
   * Get consolidated relationship context for moderation (both parents)
   */
  async getRelationshipContext(relationshipId: number): Promise<{
    blockedTopics: BlockedTopic[];
    children: UserChild[];
  }> {
    const [topics, children] = await Promise.all([
      this.getRelationshipBlockedTopics(relationshipId),
      storage.getRelationshipChildren(relationshipId)
    ]);

    console.log(`🧒 [BLOCKED_TOPICS] getRelationshipContext retrieved ${children.length} children for relationship ${relationshipId}`);
    children.forEach((child, idx) => {
      console.log(`🧒 [BLOCKED_TOPICS] Child ${idx + 1}:`, { id: child.id, name: child.name, age: child.age, nickname: child.nickname });
    });

    return {
      blockedTopics: topics.map(topic => ({
        topic_title: topic.topic_title,
        topic_description: topic.topic_description || topic.topic_title,
        severity_level: topic.severity_level
      })),
      children: children.map(child => ({
        name: child.name || 'Unknown',
        age: child.age ?? 0,
        nickname: child.nickname || null
      }))
    };
  }
}

export const blockedTopicsService = new BlockedTopicsService();