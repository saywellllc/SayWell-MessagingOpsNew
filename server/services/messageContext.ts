import { DatabaseStorage } from '../storage';

interface ContextMessage {
  id: number;
  timestamp?: string;
  timestampEastern?: Date | null;
  fromPhone: string;
  toPhone: string;
  originalMessage: string;
  finalMessage: string;
  moderationAction: string;
  isContextMessage?: boolean;
  matchType?: 'exact' | 'context-before' | 'context-after';
  relationshipId: number;
  twilioMessageId: string | null;
  deliveryStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  statusUpdatedAt: Date | null;
}

interface MessageWithContext {
  messages: ContextMessage[];
  totalFound: number;
  contextAdded: number;
}

export class MessageContextService {
  constructor(private storage: DatabaseStorage) {}

  /**
   * Get messages with surrounding context (3 before and 3 after each match)
   */
  async getMessagesWithContext(
    phone: string, 
    searchQuery: string,
    startDate: Date,
    endDate: Date,
    contextCount: number = 3
  ): Promise<MessageWithContext> {
    // First, get all messages for the phone in the date range
    const allMessages = await this.storage.getMessagesByPhoneAndDateRange(phone, startDate, endDate);
    
    if (!searchQuery) {
      // If no search query, return all messages
      return {
        messages: allMessages.map(msg => ({
          ...msg,
          matchType: 'exact' as const
        })),
        totalFound: allMessages.length,
        contextAdded: 0
      };
    }

    // Find messages that match the search query
    const searchLower = searchQuery.toLowerCase();
    const matchingMessages = allMessages.filter(msg => 
      msg.originalMessage?.toLowerCase().includes(searchLower) ||
      msg.finalMessage?.toLowerCase().includes(searchLower)
    );

    if (matchingMessages.length === 0) {
      return {
        messages: [],
        totalFound: 0,
        contextAdded: 0
      };
    }

    // Sort all messages by timestamp for context calculation
    const sortedMessages = [...allMessages].sort((a, b) => {
      const aTime = a.timestampEastern ? a.timestampEastern.toISOString() : '';
      const bTime = b.timestampEastern ? b.timestampEastern.toISOString() : '';
      return new Date(aTime).getTime() - new Date(bTime).getTime();
    });

    const messagesWithContext: ContextMessage[] = [];
    const addedIds = new Set<number>();
    let contextAdded = 0;

    for (const matchingMessage of matchingMessages) {
      const matchIndex = sortedMessages.findIndex(msg => msg.id === matchingMessage.id);
      
      if (matchIndex === -1) continue;

      // Add context messages before the match
      for (let i = Math.max(0, matchIndex - contextCount); i < matchIndex; i++) {
        const contextMsg = sortedMessages[i];
        if (!addedIds.has(contextMsg.id)) {
          messagesWithContext.push({
            ...contextMsg,
            isContextMessage: true,
            matchType: 'context-before'
          });
          addedIds.add(contextMsg.id);
          contextAdded++;
        }
      }

      // Add the matching message itself
      if (!addedIds.has(matchingMessage.id)) {
        messagesWithContext.push({
          ...matchingMessage,
          isContextMessage: false,
          matchType: 'exact'
        });
        addedIds.add(matchingMessage.id);
      }

      // Add context messages after the match
      for (let i = matchIndex + 1; i <= Math.min(sortedMessages.length - 1, matchIndex + contextCount); i++) {
        const contextMsg = sortedMessages[i];
        if (!addedIds.has(contextMsg.id)) {
          messagesWithContext.push({
            ...contextMsg,
            isContextMessage: true,
            matchType: 'context-after'
          });
          addedIds.add(contextMsg.id);
          contextAdded++;
        }
      }
    }

    // Sort final results by timestamp (newest first for display)
    messagesWithContext.sort((a, b) => {
      const aTime = a.timestamp || (a.timestampEastern ? a.timestampEastern.toISOString() : '');
      const bTime = b.timestamp || (b.timestampEastern ? b.timestampEastern.toISOString() : '');
      return new Date(bTime).getTime() - new Date(aTime).getTime();
    });

    return {
      messages: messagesWithContext,
      totalFound: matchingMessages.length,
      contextAdded
    };
  }
}