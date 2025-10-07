import { DatabaseStorage } from '../storage';
import { MessageContextService } from './messageContext';
import { OpenAIService } from './openai';
import { phoneFormatToStore } from '@shared/phoneUtils';

export interface MessageSearchParams {
  phone?: string;
  userId?: number;
  startDate: Date;
  endDate: Date;
  searchQuery?: string;
  includeContext?: boolean;
  role: 'admin' | 'user' | 'legal';
  minRelevanceScore?: number;
  // Authorization context for role-based access
  requestingUserId?: number;
  verifiedClientPhones?: string[]; // For legal role
}

export interface MessageSearchResult {
  messages: any[];
  searchContext?: {
    totalFound: number;
    contextAdded: number;
    hasSearchQuery: boolean;
  };
  aiSearchResults?: any[];
}

export class MessageSearchService {
  private contextService: MessageContextService;
  private openaiService: OpenAIService;

  constructor(private storage: DatabaseStorage) {
    this.contextService = new MessageContextService(storage);
    this.openaiService = new OpenAIService();
  }

  /**
   * Unified message search that handles all roles and search types
   */
  async searchMessages(params: MessageSearchParams): Promise<MessageSearchResult> {
    const { phone, userId, startDate, endDate, searchQuery, includeContext, role, minRelevanceScore = 65 } = params;

    console.log(`🔍 MessageSearchService: ${role} search - phone=${phone ? '[REDACTED]' : 'none'}, userId=${userId || 'none'}, query="${searchQuery ? '[QUERY PROVIDED]' : 'none'}"`);

    // Validate permissions and authorization based on role
    if (role === 'user') {
      if (!userId) {
        throw new Error('User searches require a userId');
      }
      if (params.requestingUserId && userId !== params.requestingUserId) {
        throw new Error('Users can only search their own messages');
      }
    }

    if (role === 'legal') {
      if (!phone) {
        throw new Error('Legal searches require a phone number');
      }
      // Legal role must always have verified client phones
      if (!params.verifiedClientPhones || params.verifiedClientPhones.length === 0) {
        throw new Error('Legal searches require verified client phone list');
      }
      // Normalize both the input phone and verified phones for consistent comparison
      const inputNormalized = phoneFormatToStore(phone);
      const verifiedNormalized = params.verifiedClientPhones.map(p => phoneFormatToStore(p));
      if (!verifiedNormalized.includes(inputNormalized)) {
        throw new Error('Legal access denied: phone number not in verified client list');
      }
    }

    let messages: any[] = [];
    let contextInfo = { totalFound: 0, contextAdded: 0, hasSearchQuery: !!searchQuery };

    // Determine search strategy based on available parameters and role
    let searchUserId: number | null = userId || null;

    // Normalize phone number for consistent processing
    let messageSearchPhone: string | undefined;
    if (phone) {
        messageSearchPhone = phoneFormatToStore(phone);
    }

    // For phone-based searches, try to get user ID for more accurate results
    if (messageSearchPhone && !searchUserId) {
      try {
        searchUserId = await this.storage.getUserIdByPhoneNumber(messageSearchPhone);
        console.log(`👤 ${role} search: Found user ID ${searchUserId} for phone [REDACTED]`);
      } catch (error) {
        console.log(`⚠️ Could not find user ID for phone [REDACTED], using phone-based search:`, error);
      }
    }

    // Execute search based on context requirements and role restrictions
    if (searchQuery && includeContext && messageSearchPhone && role === 'admin') {
      // Context search (admin only) - users and legal roles cannot use context search to prevent overfetching
      const result = await this.contextService.getMessagesWithContext(messageSearchPhone, searchQuery, startDate, endDate, 3);
      messages = result.messages;
      contextInfo = { 
        totalFound: result.totalFound, 
        contextAdded: result.contextAdded, 
        hasSearchQuery: true 
      };
      console.log(`🔍 Context search: found ${result.totalFound} matches with ${result.contextAdded} context messages`);
    } else {
      // Direct search - for legal role, always use phone-based search to prevent overfetching
      if (role === 'legal' && messageSearchPhone) {
        // Legal searches must be strictly phone-based to prevent accessing unauthorized messages
        messages = await this.storage.getMessagesByPhoneAndDateRange(messageSearchPhone, startDate, endDate);
        console.log(`💬 ${role} search: Retrieved ${messages.length} messages for phone [REDACTED] (phone-based)`);
      } else if (searchUserId && role !== 'legal') {
        // Non-legal searches can use user ID for efficiency
        messages = await this.storage.getMessagesByUserIdAndDateRange(searchUserId, startDate, endDate);
        console.log(`💬 ${role} search: Retrieved ${messages.length} messages for user ID ${searchUserId}`);
      } else if (messageSearchPhone) {
        // Fallback to phone-based search
        messages = await this.storage.getMessagesByPhoneAndDateRange(messageSearchPhone, startDate, endDate);
        console.log(`💬 ${role} search: Retrieved ${messages.length} messages for phone [REDACTED] (fallback)`);
      }
      contextInfo.totalFound = messages.length;
    }

    // Apply keyword filtering if search query provided but no context search
    if (searchQuery && !includeContext) {
      const searchLower = searchQuery.toLowerCase();
      messages = messages.filter(msg => 
        msg.originalMessage?.toLowerCase().includes(searchLower) ||
        msg.finalMessage?.toLowerCase().includes(searchLower)
      );
      contextInfo.totalFound = messages.length;
      console.log(`🔍 Keyword filter: ${messages.length} messages match "${searchQuery}"`);
    }

    // Add direction information for display
    const messagesWithDirection = messages.map(msg => {
      const direction = this.determineDirection(msg, messageSearchPhone, searchUserId, role);
      return {
        ...msg,
        direction
      };
    });

    // Apply role-based filtering and additional security constraints
    const filteredMessages = this.applyRoleBasedFiltering(messagesWithDirection, role, messageSearchPhone);

    console.log(`📊 ${role} search complete: ${filteredMessages.length} messages returned`);

    return {
      messages: filteredMessages,
      searchContext: contextInfo
    };
  }

  /**
   * AI-powered message search
   */
  async searchMessagesWithAI(params: MessageSearchParams & { messages: any[] }): Promise<any[]> {
    const { phone, searchQuery, messages, minRelevanceScore = 65 } = params;

    if (!searchQuery || !phone) {
      return [];
    }

    console.log(`🤖 AI Search: Processing ${messages.length} messages for query "${searchQuery}"`);

    try {
      const results = await this.openaiService.searchMessages(searchQuery, messages, phone, minRelevanceScore);
      console.log(`🤖 AI Search: Found ${results.length} relevant messages`);
      return results;
    } catch (error) {
      console.error('AI search failed:', error);
      return [];
    }
  }

  /**
   * Determine message direction for display
   */
  private determineDirection(message: any, messageSearchPhone?: string, userId?: number | null, role?: string): string {
    // For user searches, use userId - the most reliable method
    if (userId && message.senderId) {
      return message.senderId === userId ? 'outbound' : 'inbound';
    }

    // For phone-based searches, normalize both phones for comparison
    if (messageSearchPhone && message.fromPhone) {
      try {
        const messageFromPhone = phoneFormatToStore(message.fromPhone);
        const normalizedSearchPhone = phoneFormatToStore(messageSearchPhone);
        
        // TalkBack messages: if the message is FROM the search phone, it's outbound
        // If it's TO the search phone (from TalkBack or other parent), it's inbound
        return messageFromPhone === normalizedSearchPhone ? 'outbound' : 'inbound';
      } catch (error) {
        // If normalization fails, fall back to direct comparison
        return message.fromPhone === messageSearchPhone ? 'outbound' : 'inbound';
      }
    }

    // Default fallback
    return 'unknown';
  }

  /**
   * Apply role-based filtering and data masking
   */
  private applyRoleBasedFiltering(messages: any[], role: string, authorizedPhone?: string): any[] {
    switch (role) {
      case 'admin':
        // Admins see everything - no filtering needed
        return messages;

      case 'user':
        // Users see everything about their own messages, EXCEPT ~not saved~ privacy-protected messages
        return messages.filter(msg => msg.originalMessage !== '~not saved~');

      case 'legal':
        // Legal partners see only messages strictly related to their authorized phone
        // Also filter out ~not saved~ privacy-protected messages
        if (!authorizedPhone) {
          console.warn('Legal role filtering requires authorized phone');
          return [];
        }
        return messages.filter(msg => {
          try {
            // Filter out ~not saved~ privacy-protected messages
            if (msg.originalMessage === '~not saved~') {
              return false;
            }
            const fromPhoneNormalized = phoneFormatToStore(msg.fromPhone || '');
            const toPhoneNormalized = phoneFormatToStore(msg.toPhone || '');
            const normalizedAuthorizedPhone = phoneFormatToStore(authorizedPhone);
            
            // Include message if either from or to matches authorized phone
            // This includes TalkBack messages where toPhone matches the user
            return fromPhoneNormalized === normalizedAuthorizedPhone || toPhoneNormalized === normalizedAuthorizedPhone;
          } catch (error) {
            // If normalization fails, exclude message for security
            console.warn(`Legal filtering error for message ${msg.id}:`, error);
            return false;
          }
        });

      default:
        // Unknown role - return no messages for security
        console.warn(`Unknown role in message search: ${role}`);
        return [];
    }
  }

  /**
   * Helper to decrypt message content if needed (fallback safety)
   * Note: This should not be needed as storage layer handles decryption,
   * but provides a safety net for consistency
   */
  private async decryptIfNeeded(message: any): Promise<any> {
    // This is handled in the storage layer, but we include this as a safety check
    // The storage layer's getMessagesByPhoneAndDateRange and getMessagesByUserIdAndDateRange
    // already handle decryption, so this should not be needed in normal operations
    return message;
  }
}