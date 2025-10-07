import OpenAI from 'openai';

// the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export interface ModerationResult {
  action: 'pass' | 'block' | 'rewrite';
  reason: string;
  confidence: 'low' | 'medium' | 'high';
  originalMessage: string;
  finalMessage: string | null;
  suggestedRewrite?: string;
}

export interface UserContext {
  blockedTopics?: Array<{
    topic_title: string;
    topic_description: string;
    severity_level: 'low' | 'medium' | 'high';
  }>;
  children?: Array<{
    name: string;
    age: number;
  }>;
  senderModerationSettings?: {
    focusChildrenOnly: boolean;
    allowPersonalRelationship: boolean;
    profanitySetting: string;
    profanityStrictness: string;
    kindnessSetting: string; // Sender's tone preference for their own rewrites
  };
  combinedModerationSettings?: {
    focusChildrenOnly: boolean; // Most restrictive wins
    allowPersonalRelationship: boolean; // Most restrictive wins
    profanitySetting: string; // Most restrictive wins
    profanityStrictness: string; // Most restrictive wins
  };
}

export interface ConversationMessage {
  sender: string;
  message: string;
  timestamp: Date;
}

export class OpenAIService {
  /**
   * Moderate message using OpenAI with user-specific context
   */
  async moderateMessage(
    message: string,
    senderPhone: string,
    userContext?: UserContext,
    conversationHistory?: ConversationMessage[]
  ): Promise<ModerationResult> {
    try {
      // Debug logging FIRST to see what we receive
      console.log(`🔍 OPENAI RECEIVED CONTEXT:`, {
        hasContext: !!userContext,
        childrenCount: userContext?.children?.length || 0,
        children: userContext?.children,
        hasSenderSettings: !!userContext?.senderModerationSettings,
        hasCombinedSettings: !!userContext?.combinedModerationSettings,
        senderSettings: userContext?.senderModerationSettings,
        combinedSettings: userContext?.combinedModerationSettings
      });

      // Quick keyword check for obvious violations before calling OpenAI
      const quickCheck = this.quickModerationCheck(message, userContext?.blockedTopics || []);
      if (quickCheck) {
        return quickCheck;
      }

      // Build context-aware prompt with conversation history
      const systemPrompt = this.buildModerationPrompt(userContext, conversationHistory);

      // Debug logging for OpenAI prompt
      console.log(`🔍 OPENAI PROMPT DEBUG for message: "${message}"`);
      console.log(`📝 System prompt sent to OpenAI:\n${systemPrompt}`);

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: systemPrompt
          },
          {
            role: "user",
            content: `Please moderate this co-parent message: "${message}"`
          }
        ],
        response_format: { type: "json_object" },
        temperature: 0.3,
        max_completion_tokens: 500
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');

      return {
        action: result.action || 'pass',
        reason: result.reason || 'Message approved',
        confidence: result.confidence || 'medium',
        originalMessage: message,
        finalMessage: result.finalMessage || (result.action === 'pass' ? message : null),
        suggestedRewrite: result.suggestedRewrite
      };

    } catch (error) {
      console.error('❌ OpenAI moderation failed:', error);

      // Fallback to simple moderation
      return this.fallbackModeration(message);
    }
  }

  /**
   * Quick keyword-based check before OpenAI call
   */
  private quickModerationCheck(
    message: string,
    blockedTopics: Array<{ topic_description: string; severity_level: string }>
  ): ModerationResult | null {
    const lowerMessage = message.toLowerCase();

    // Check for high-severity blocked topics
    for (const topic of blockedTopics) {
      if (topic.severity_level === 'high') {
        // Extract meaningful keywords from the topic description
        const description = topic.topic_description.toLowerCase();

        // Look for specific key phrases that indicate the blocked topic
        const keyPhrases = [
          'child support',
          'financial disputes',
          'money',
          'payments',
          'bills',
          'expenses',
          'afford',
          'cost',
          'expensive'
        ];

        for (const phrase of keyPhrases) {
          if (description.includes(phrase) && lowerMessage.includes(phrase)) {
            return {
              action: 'block',
              reason: `The message mentions '${phrase}', has been added as an off-limits topic for discussion.`,
              confidence: 'high',
              originalMessage: message,
              finalMessage: null
            };
          }
        }

        // Fallback: split description by common separators and check
        const keywords = description.split(/[,;]/).map(k => k.trim());
        for (const keyword of keywords) {
          if (keyword.length > 2 && lowerMessage.includes(keyword)) {
            return {
              action: 'block',
              reason: `The message mentions '${keyword}', has been added as an off-limits topic for discussion.`,
              confidence: 'high',
              originalMessage: message,
              finalMessage: null
            };
          }
        }
      }
    }

    return null;
  }

  /**
   * Build context-aware moderation prompt with conversation history
   */
  private buildModerationPrompt(userContext?: UserContext, conversationHistory?: ConversationMessage[]): string {
    let prompt = `You are an AI moderator for SayWell, a co-parent communication platform. Your job is to ensure respectful, child-focused communication between separated parents.

MODERATION ACTIONS:
- "pass": Allow message through unchanged
- "block": Block inappropriate messages completely  
- "rewrite": Improve emotional messages while preserving intent and not adding new information

GUIDELINES:
- Lean towards "pass" for neutral, factual, or practical messages
- Focus on children's wellbeing and practical coordination
- Block harassment, threats, or highly inappropriate content
- Only rewrite messages that are truly problematic and that have real content
- Minor typos, casual language, or abbreviations (like "jr") should PASS through
- Preserve important logistical information (times, dates, locations)
- Allow respectful disagreement and normal parenting discussions
- Be permissive with everyday co-parenting communication

`;

    // Apply combined moderation settings (most restrictive wins)
    if (userContext?.combinedModerationSettings) {
      const settings = userContext.combinedModerationSettings;
      
      if (settings.focusChildrenOnly) {
        prompt += `FOCUS ON CHILDREN: Both parents have requested that discussions focus exclusively on the children. Block or rewrite messages that discuss the parents' personal relationship or unrelated topics.\n\n`;
      } else if (!settings.allowPersonalRelationship) {
        prompt += `PERSONAL RELATIONSHIP: One parent has requested no discussion about their personal relationship. Block or rewrite messages that discuss the parents' personal relationship.\n\n`;
      }

      if (settings.profanitySetting === 'dont-allow') {
        if (settings.profanityStrictness === 'avoid-all') {
          prompt += `PROFANITY: Block ALL profanity and inappropriate language, even mild language.\n\n`;
        } else {
          prompt += `PROFANITY: Block severe profanity and inappropriate language targeting the other parent.\n\n`;
        }
      } else if (settings.profanitySetting === 'allow-non-targeting') {
        prompt += `PROFANITY: Allow non-targeting profanity (like frustration expressed about situations), but block profanity directed at the other parent.\n\n`;
      }
    }

    // Apply sender's tone preference for rewrites
    if (userContext?.senderModerationSettings?.kindnessSetting) {
      const tone = userContext.senderModerationSettings.kindnessSetting;
      if (tone === 'nice') {
        prompt += `TONE FOR REWRITES: When rewriting this sender's messages, use a warm, friendly, and cooperative tone.\n\n`;
      } else if (tone === 'direct') {
        prompt += `TONE FOR REWRITES: When rewriting this sender's messages, use a direct, business-like tone. Be factual and to-the-point.\n\n`;
      }
    }

    // Add children context if available
    if (userContext?.children && userContext.children.length > 0) {
      const childrenInfo = userContext.children
        .map(child => {
          // Ensure we have a valid name and age
          const name = child.name || 'Unknown';
          const age = child.age || 0;
          let info = `${name} (age ${age})`;
          if ((child as any).nickname) {
            info += ` aka "${(child as any).nickname}"`;
          }
          return info;
        })
        .join(', ');
      prompt += `CHILDREN CONTEXT: These co-parents are caring for: ${childrenInfo}\n\n`;
    }

    // Add recent conversation history for context
    if (conversationHistory && conversationHistory.length > 0) {
      prompt += `RECENT CONVERSATION (last hour):\n`;
      conversationHistory.forEach((msg, index) => {
        const timeAgo = Math.round((new Date().getTime() - msg.timestamp.getTime()) / (1000 * 60));
        prompt += `${index + 1}. ${msg.sender} (${timeAgo}m ago): "${msg.message}"\n`;
      });
      prompt += `\nConsider this conversation context when moderating. Look for:
- Continuing inappropriate patterns or escalating conflicts
- Responses that might be reactive or emotional based on previous messages
- Messages that make more sense or seem more reasonable given the conversation flow
- Follow-up questions or clarifications that relate to previous messages

`;
    }

    // Add blocked topics context if available
    if (userContext?.blockedTopics && userContext.blockedTopics.length > 0) {
      prompt += `TOPICS TO AVOID:\n`;
      userContext.blockedTopics.forEach(topic => {
        prompt += `- ${topic.topic_description}\n`;
      });
      prompt += `\nWhen messages mention these topics, block them or rewrite them to redirect the conversation.

When blocking messages due to these topics, use this message format:
"The message mentions a topic that has been added as an off-limits topic for discussion."

\n\n`;
    }

    prompt += `Return JSON with: {"action": "pass|block|rewrite", "reason": "explanation", "confidence": "low|medium|high", "finalMessage": "approved or rewritten text", "suggestedRewrite": "if rewriting, the improved version"}`;

    return prompt;
  }

  /**
   * Fallback moderation when OpenAI fails
   */
  private fallbackModeration(message: string): ModerationResult {
    const lowerMessage = message.toLowerCase();

    // Simple blocked words check
    const blockedWords = ['hate', 'stupid', 'idiot', 'shut up', 'fuck', 'asshole', 'ass'];
    for (const word of blockedWords) {
      if (lowerMessage.includes(word)) {
        return {
          action: 'block',
          reason: 'Message contains inappropriate language',
          confidence: 'high',
          originalMessage: message,
          finalMessage: null
        };
      }
    }

    // Simple rewrite check
    const emotionalWords = ['angry', 'furious', 'terrible', 'awful', 'horrible'];
    for (const word of emotionalWords) {
      if (lowerMessage.includes(word)) {
        const rewritten = message.replace(new RegExp(word, 'gi'), 'concerned');
        return {
          action: 'rewrite',
          reason: 'Message contains emotional language',
          confidence: 'medium',
          originalMessage: message,
          finalMessage: rewritten,
          suggestedRewrite: rewritten
        };
      }
    }

    // Default: pass through
    return {
      action: 'pass',
      reason: 'Message approved',
      confidence: 'high',
      originalMessage: message,
      finalMessage: message
    };
  }

  /**
   * Generate AI Parent B response for TalkBack mode
   */
  async generateTalkBackResponse(
    incomingMessage: string,
    conversationHistory: string[] = [],
    userContext?: UserContext
  ): Promise<string> {
    try {
      let prompt = `You are AI Parent B in a co-parenting communication system. Respond as a responsible co-parent would but dont be overly nice.

GUIDELINES:
- Keep responses brief and natural (1 sentence typically)
- Focus on children's needs and practical coordination
- Be cooperative 75% of the time, but also assert your own needs and boundaries

`;

      // Add children context
      if (userContext?.children && userContext.children.length > 0) {
        const childrenInfo = userContext.children
          .map(child => `${child.name} (age ${child.age})`)
          .join(', ');
        prompt += `You are co-parenting: ${childrenInfo}\n\n`;
      }

      // Add conversation history if available
      if (conversationHistory.length > 0) {
        prompt += `Recent conversation:\n${conversationHistory.slice(-6).join('\n')}\n\n`;
      }

      prompt += `Respond to this message: "${incomingMessage}"

Your response:`;

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.7,
        max_completion_tokens: 150
      });

      return response.choices[0].message.content?.trim() || "Thanks for letting me know.";

    } catch (error) {
      console.error('❌ TalkBack response generation failed:', error);

      // Simple fallback responses
      const fallbacks = [
        "Got it, thanks for the update.",
        "Sounds good. Let me know if anything changes.",
        "Thanks for letting me know. I'll make sure to handle that.",
        "Understood. I'll coordinate accordingly.",
        "Thanks for the heads up."
      ];

      return fallbacks[Math.floor(Math.random() * fallbacks.length)];
    }
  }

  /**
   * AI-powered message search for legal discovery
   */
  async searchMessages(query: string, messages: any[], phone: string, minRelevanceScore: number = 65): Promise<any[]> {
    try {
      console.log(`🔍 OPENAI SEARCH DEBUG: Starting search for "${query}"`);
      console.log(`📊 OPENAI SEARCH DEBUG: Processing ${messages.length} messages for phone ${phone}`);

      // Prepare messages for AI analysis
      const messageTexts = messages.map((msg, index) => {
        const direction = msg.fromPhone === phone ? 'Sent' : 'Received';

        // Handle different timestamp formats
        let timestamp;
        try {
          if (msg.timestampEastern) {
            timestamp = new Date(msg.timestampEastern).toLocaleString('en-US', {
              timeZone: 'America/New_York',
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit'
            });
          } else if (msg.timestamp) {
            timestamp = new Date(msg.timestamp).toLocaleString('en-US', {
              timeZone: 'America/New_York',
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit'
            });
          } else {
            timestamp = 'Unknown';
          }
        } catch (e) {
          timestamp = 'Invalid Date';
        }

        // Extract message content from various possible fields
        // Database uses: processed_message (final), original_message
        // Frontend may use: finalMessage, originalMessage, content, etc.
        const messageContent = msg.processed_message || msg.finalMessage ||
                          (typeof msg === 'string' ? msg : JSON.stringify(msg));

        return `${index + 1}. [${timestamp}] ${direction}: "${messageContent}"`;
      });

      const formattedMessages = messageTexts.join('\n');

      console.log(`📝 OPENAI SEARCH DEBUG: Prepared ${messageTexts.length} messages for analysis`);
      console.log(`📋 OPENAI SEARCH DEBUG: Sample of first 3 messages:`);
      messageTexts.slice(0, 3).forEach((msg, i) => {
        console.log(`   ${i + 1}. ${msg.substring(0, 100)}...`);
      });

      const searchPrompt = `Analyze these ${messageTexts.length} co-parent communication messages and identify which ones are relevant to this search query: "${query}"

Messages to analyze:
${formattedMessages}

Return ONLY messages that are directly relevant to the search query. Consider:
- Direct mentions of the topic
- Related activities or discussions
- Responses that clearly relate to the query topic
- Messages that provide important context or background

RELEVANCE SCORING: Use this scale:
- 90-100: Directly answers or addresses the search query
- 80-89: Highly relevant, contains key information about the topic
- 70-79: Moderately relevant, mentions topic or related concepts
- 60-69: Somewhat relevant, provides context or background
- Below 60: Not relevant enough to include

DO NOT include messages that only have:
- Generic responses like "ok", "yes", "no" without clear context
- Unrelated casual conversation
- Messages where relevance requires significant assumptions or contextual clues

CONTEXT AWARENESS: A message like "Yes, let's do that" or "I agree" might be highly relevant if it's responding to a previous message about the search topic. Consider the conversational flow and relationships between messages.

Return JSON format:
{
  "relevantMessages": [
    {
      "messageIndex": number,
      "relevanceScore": number,
      "explanation": "why this message is relevant, including context from other messages",
      "keyPhrases": ["phrase1", "phrase2"]
    }
  ],
  "summary": "Brief summary of findings related to the search query, including contextual relationships"
}

Focus on:
- Decisions related to children (custody, scheduling, medical, education)
- Financial discussions (if query relates to finances)
- Communication violations or concerning patterns
- Key dates, agreements, or changes mentioned
- Evidence of compliance or non-compliance with agreements`;

      console.log(`🤖 OPENAI SEARCH DEBUG: Sending request to OpenAI with ${searchPrompt.length} character prompt`);

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "You are a legal AI assistant analyzing co-parent communications for discovery purposes."
          },
          {
            role: "user",
            content: searchPrompt
          }
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
        max_completion_tokens: 2000
      });

      console.log(`✅ OPENAI SEARCH DEBUG: Received response from OpenAI`);
      console.log(`📋 OPENAI SEARCH DEBUG: Response content (first 500 chars): ${response.choices[0].message.content?.substring(0, 500) || 'No content'}`);

      const analysisResult = JSON.parse(response.choices[0].message.content || '{}');

      // Map results back to original messages with highlighting and filter by relevance threshold
      const relevantMessages = messages.filter((msg, index) => {
        const relevantMsg = analysisResult.relevantMessages?.find(
          (rm: any) => rm.messageIndex === index + 1
        );
        return relevantMsg && relevantMsg.relevanceScore >= minRelevanceScore;
      }).map((msg, index) => {
        const originalIndex = messages.indexOf(msg);
        const relevantMsg = analysisResult.relevantMessages?.find(
          (rm: any) => rm.messageIndex === originalIndex + 1
        );

        return {
          ...msg,
          highlighted: true,
          relevanceScore: relevantMsg?.relevanceScore || 0,
          aiExplanation: relevantMsg?.explanation || null
        };
      });

      console.log(`🔍 AI Search completed: Found ${analysisResult.relevantMessages?.length || 0} relevant messages for query: "${query}"`);
      console.log(`📋 AI Search returning ${relevantMessages.length} filtered relevant messages (out of ${messages.length} total)`);

      return relevantMessages;

    } catch (error) {
      console.error('❌ AI message search failed:', error);

      // Fallback: simple text matching - return only matching messages
      const relevantMessages = messages.filter(msg =>
        (msg.finalMessage || '').toLowerCase().includes(query.toLowerCase())
      ).map(msg => ({
        ...msg,
        highlighted: true,
        relevanceScore: 75,
        aiExplanation: `Contains keyword: "${query}"`
      }));

      console.log(`🔍 AI Search fallback: Found ${relevantMessages.length} messages containing "${query}"`);
      return relevantMessages;
    }
  }
}

const openaiService = new OpenAIService();
export default openaiService;