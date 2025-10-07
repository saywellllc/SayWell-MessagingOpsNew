import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Send, Phone, Trash2 } from 'lucide-react';
import { useLocation } from 'wouter';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { format } from "date-fns";
import { toZonedTime } from "date-fns-tz";
import { phoneFormatToDisplay } from '@shared/phoneUtils';

interface Message {
  id: string;
  sender: 'parent_a' | 'parent_b' | 'ai';
  content: string;
  timestamp: Date;
  moderated?: boolean;
  originalContent?: string;
  moderationAction?: 'pass' | 'rewrite' | 'block';
  originalSender?: 'parent_a' | 'parent_b'; // For AI messages, track who they're meant for
  suggestedRewrite?: string; // Store the suggested rewritten text
}

export default function SMSSimulator() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [parentAInput, setParentAInput] = useState('');
  const [parentBInput, setParentBInput] = useState('');
  const [selectedParentA, setSelectedParentA] = useState<string>('+14708278275');
  const [selectedParentB, setSelectedParentB] = useState<string>('+14048197223');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Fetch relationships to get available phone numbers
  const { data: relationshipsData } = useQuery({
    queryKey: ['/api/admin/relationships/list'],
  });

  // Extract unique phone numbers from relationships
  const availablePhoneNumbers = useMemo(() => {
    if (!(relationshipsData as any)?.relationships) return [];
    
    const phoneNumbers = new Set<string>();
    (relationshipsData as any).relationships.forEach((rel: any) => {
      if (rel.parent_a_phone) phoneNumbers.add(rel.parent_a_phone);
      if (rel.parent_b_phone && rel.parent_b_phone !== 'AI_PARENT_B' && rel.parent_b_phone !== 'TALKBACK' && rel.parent_b_phone !== null) {
        phoneNumbers.add(rel.parent_b_phone);
      }
    });
    
    return Array.from(phoneNumbers).map(phone => ({
      phone,
      label: `${phoneFormatToDisplay(phone)}${phone === '+14708278275' ? ' (Default Parent A)' : phone === '+14048197223' ? ' (Default Parent B)' : ''}`
    }));
  }, [relationshipsData]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Ensure Parent B is set to a different phone number than Parent A
  useEffect(() => {
    if (availablePhoneNumbers.length >= 2 && selectedParentA === selectedParentB) {
      const otherPhoneNumber = availablePhoneNumbers.find(item => item.phone !== selectedParentA);
      if (otherPhoneNumber) {
        setSelectedParentB(otherPhoneNumber.phone);
        console.log('Auto-corrected Parent B to:', otherPhoneNumber.phone, 'to avoid conflict with Parent A:', selectedParentA);
      }
    }
  }, [availablePhoneNumbers, selectedParentA, selectedParentB]);

  // Simulate message moderation (testing only - does not log to database)
  const moderateMessageMutation = useMutation({
    mutationFn: async (messageData: { message: string; senderPhone: string }) => {
      // Use a test endpoint that only moderates without logging
      const response = await fetch('/api/messages/moderate-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageData.message,
          senderPhone: messageData.senderPhone,
          testMode: true // Flag to indicate this is for testing only
        }),
      });
      if (!response.ok) throw new Error('Moderation failed');
      return response.json();
    },
    onSuccess: (result, variables) => {
      const { message, senderPhone } = variables;
      const sender = senderPhone === selectedParentA ? 'parent_a' : 'parent_b';
      
      console.log('Message from:', senderPhone, 'determined as:', sender, 'ParentA:', selectedParentA, 'ParentB:', selectedParentB);
      
      if (result.action === 'block') {
        // Only show the original message on the sender's side (not delivered to recipient)
        const originalMessage: Message = {
          id: Date.now().toString() + '_original',
          sender,
          content: message, // Remove the blocked indicator from the original message
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'block'
        };
        
        // Then show system notification only to sender
        const systemMessage: Message = {
          id: Date.now().toString(),
          sender: 'ai',
          content: `SayWell: Message blocked - ${result.reason || "Message violated content policy"}`,
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'block',
          originalSender: sender // Track who this message is for
        };
        setMessages(prev => [...prev, originalMessage, systemMessage]);
        
        toast({
          title: "Message Blocked",
          description: "System notification sent",
        });
      } else if (result.action === 'rewrite') {
        // Only show the original message on the sender's side (not delivered to recipient)
        const originalMessage: Message = {
          id: Date.now().toString() + '_original',
          sender,
          content: message, // Remove the rewritten indicator from the original message
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'rewrite'
        };
        
        // Then show system notification with rewrite suggestion only to sender
        const systemMessage: Message = {
          id: Date.now().toString(),
          sender: 'ai',
          content: `SayWell: Msg blocked. Suggested rewrite: "${result.finalMessage}". To send this message reply with Z`,
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'rewrite',
          originalSender: sender, // Track who this message is for
          suggestedRewrite: result.finalMessage
        };
        
        setMessages(prev => [...prev, originalMessage, systemMessage]);
        
        toast({
          title: "Message Rewritten",
          description: "SayWell suggests an improved version"
        });
      } else {
        // Pass through unchanged - message appears on both sides
        const passedMessage: Message = {
          id: Date.now().toString(),
          sender,
          content: message,
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'pass'
        };
        setMessages(prev => [...prev, passedMessage]);
      }
    },
    onError: () => {
      toast({
        title: "Moderation Error",
        description: "Failed to process message through AI moderation",
        variant: "destructive"
      });
    }
  });

  const sendMessage = (sender: 'parent_a' | 'parent_b', content: string) => {
    if (!content.trim()) return;

    const senderPhone = sender === 'parent_a' ? selectedParentA : selectedParentB;
    
    // Check if this is a "Z" approval confirmation
    if (content.trim().toLowerCase() === 'z') {
      // Find the most recent rewrite suggestion for this sender
      const recentRewriteMessage = messages
        .slice()
        .reverse()
        .find(msg => 
          msg.sender === 'ai' && 
          msg.moderationAction === 'rewrite' && 
          msg.originalSender === sender &&
          msg.suggestedRewrite
        );
      
      if (recentRewriteMessage) {
        // Show the "Z" confirmation from user
        const zMessage: Message = {
          id: Date.now().toString() + '_z',
          sender,
          content: 'Z',
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'pass'
        };
        
        // Show the approved rewritten message being sent
        const approvedMessage: Message = {
          id: Date.now().toString() + '_approved',
          sender,
          content: recentRewriteMessage.suggestedRewrite!,
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'pass'
        };
        
        setMessages(prev => [...prev, zMessage, approvedMessage]);
        
        toast({
          title: "Message Approved",
          description: "Rewritten message sent successfully"
        });
      } else {
        // No pending approval found
        const noApprovalMessage: Message = {
          id: Date.now().toString(),
          sender: 'ai',
          content: `SayWell: No pending message approval found. Send a message that needs approval first.`,
          timestamp: new Date(),
          moderated: true,
          moderationAction: 'block',
          originalSender: sender
        };
        
        setMessages(prev => [...prev, noApprovalMessage]);
        
        toast({
          title: "No Pending Approval",
          description: "Send a message that needs approval first"
        });
      }
    } else {
      // Regular message - send through moderation  
      moderateMessageMutation.mutate({
        message: content.trim(),
        senderPhone
      });
    }

    // Clear input
    if (sender === 'parent_a') {
      setParentAInput('');
    } else {
      setParentBInput('');
    }
  };

  const clearConversation = () => {
    setMessages([]);
    toast({
      title: "Conversation Cleared",
      description: "All messages have been removed"
    });
  };

  const formatTime = (date: Date) => {
    // Convert to Eastern timezone and format
    const easternTime = toZonedTime(date, 'America/New_York');
    return format(easternTime, 'hh:mm a');
  };

  const getMessageStyle = (message: Message, viewContext: 'parent_a' | 'parent_b') => {
    const baseStyle = "max-w-xs p-3 rounded-lg text-sm break-words";
    
    // AI messages should be styled as system notifications
    if (message.sender === 'ai') {
      return `${baseStyle} bg-yellow-100 text-yellow-900 border border-yellow-300`; // System notification style
    }
    
    // Messages styled based on view context - your own messages are blue, others are gray
    if (viewContext === 'parent_a') {
      // In Parent A's view: Parent A messages are blue (sent), Parent B messages are gray (received)
      if (message.sender === 'parent_a') {
        return `${baseStyle} bg-blue-500 text-white`; // Parent A's own messages
      } else {
        return `${baseStyle} bg-gray-200 text-gray-900`; // Parent B's messages as received
      }
    } else {
      // In Parent B's view: Parent B messages are blue (sent), Parent A messages are gray (received)
      if (message.sender === 'parent_b') {
        return `${baseStyle} bg-blue-500 text-white`; // Parent B's own messages
      } else {
        return `${baseStyle} bg-gray-200 text-gray-900`; // Parent A's messages as received
      }
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            size="sm"
            onClick={() => setLocation('/adminsw')}
            className="flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Admin
          </Button>
          <div>
            <h1 className="text-3xl font-bold">SMS Conversation Simulator</h1>
            <p className="text-muted-foreground">
              Test AI moderation with real user configurations. Messages show actual SMS results as they would appear to users.
            </p>
          </div>
        </div>
        <Button 
          variant="outline" 
          onClick={clearConversation}
          className="flex items-center gap-2"
        >
          <Trash2 className="h-4 w-4" />
          Clear
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-6">
        {/* Parent A Side */}
        <Card className="h-[600px] flex flex-col">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Phone className="h-5 w-5" />
                Parent A
              </div>
              <Select value={selectedParentA} onValueChange={setSelectedParentA}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="Select phone number" />
                </SelectTrigger>
                <SelectContent>
                  {availablePhoneNumbers.map((item) => (
                    <SelectItem key={item.phone} value={item.phone}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col">
            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto mb-4 p-4 bg-gray-50 rounded-lg max-h-[400px] min-h-[400px] custom-scrollbar">
              <div className="space-y-3">
                {messages.filter(message => {
                  // Show all passed messages on both sides
                  if (message.moderationAction === 'pass') return true;
                  // Only show blocked/rewrite messages to the original sender
                  if (message.sender === 'ai') return message.originalSender === 'parent_a';
                  // Show parent messages - either sender is parent_a or no moderation action was applied
                  if (message.sender === 'parent_a') return true;
                  return !message.moderationAction;
                }).map((message) => (
                  <div key={message.id} className="space-y-1">
                    {message.sender === 'parent_a' ? (
                      // Parent A's messages (right-aligned, as sent messages in Parent A's view)
                      <div className="flex justify-end">
                        <div className={getMessageStyle(message, 'parent_a')}>
                          {message.content}
                        </div>
                      </div>
                    ) : message.sender === 'parent_b' ? (
                      // Parent B's messages (left-aligned, as received messages in Parent A's view)
                      <div className="flex justify-start">
                        <div className={getMessageStyle(message, 'parent_a')}>
                          {message.content}
                        </div>
                      </div>
                    ) : message.sender === 'ai' && (message.originalSender === 'parent_a' || !message.originalSender) ? (
                      // AI messages meant for Parent A (center-aligned as system messages)
                      <div className="flex justify-center">
                        <div className={getMessageStyle(message, 'parent_a')}>
                          {message.content}
                          {message.suggestedRewrite && (
                            <div className="mt-2 pt-2 border-t border-yellow-300">
                              <Button 
                                size="sm" 
                                variant="outline"
                                onClick={() => {
                                  const rewrittenMessage = message.suggestedRewrite || '';
                                  if (rewrittenMessage.trim()) {
                                    sendMessage('parent_a', rewrittenMessage);
                                    toast({
                                      title: "Message Sent",
                                      description: "Rewritten message sent successfully"
                                    });
                                  }
                                }}
                                className="text-xs"
                              >
                                Use This Message
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : null}
                    <div className="text-xs text-gray-500 text-center">
                      {formatTime(message.timestamp)}
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Input Area */}
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage('parent_a', parentAInput);
              }}
              className="flex gap-2"
            >
              <Input
                value={parentAInput}
                onChange={(e) => setParentAInput(e.target.value)}
                placeholder="Type a message..."
                className="flex-1"
                disabled={moderateMessageMutation.isPending}
              />
              <Button 
                type="submit" 
                size="sm"
                disabled={!parentAInput.trim() || moderateMessageMutation.isPending}
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Parent B Side */}
        <Card className="h-[600px] flex flex-col">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Phone className="h-5 w-5" />
                Parent B
              </div>
              <Select value={selectedParentB} onValueChange={setSelectedParentB}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="Select phone number" />
                </SelectTrigger>
                <SelectContent>
                  {availablePhoneNumbers.map((item) => (
                    <SelectItem key={item.phone} value={item.phone}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col">
            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto mb-4 p-4 bg-gray-50 rounded-lg max-h-[400px] min-h-[400px] custom-scrollbar">
              <div className="space-y-3">
                {messages.filter(message => {
                  // Show all passed messages on both sides
                  if (message.moderationAction === 'pass') return true;
                  // Only show blocked/rewrite messages to the original sender
                  if (message.sender === 'ai') return message.originalSender === 'parent_b';
                  // Show parent messages - either sender is parent_b or no moderation action was applied
                  if (message.sender === 'parent_b') return true;
                  return !message.moderationAction;
                }).map((message) => (
                  <div key={message.id} className="space-y-1">
                    {message.sender === 'parent_b' ? (
                      // Parent B's messages (right-aligned, as sent messages in Parent B's view)
                      <div className="flex justify-end">
                        <div className={getMessageStyle(message, 'parent_b')}>
                          {message.content}
                        </div>
                      </div>
                    ) : message.sender === 'parent_a' ? (
                      // Parent A's messages (left-aligned, as received messages in Parent B's view)
                      <div className="flex justify-start">
                        <div className={getMessageStyle(message, 'parent_b')}>
                          {message.content}
                        </div>
                      </div>
                    ) : message.sender === 'ai' && message.originalSender === 'parent_b' ? (
                      // AI messages meant for Parent B (center-aligned as system messages)
                      <div className="flex justify-center">
                        <div className={getMessageStyle(message, 'parent_b')}>
                          {message.content}
                          {message.suggestedRewrite && (
                            <div className="mt-2 pt-2 border-t border-yellow-300">
                              <Button 
                                size="sm" 
                                variant="outline"
                                onClick={() => {
                                  const rewrittenMessage = message.suggestedRewrite || '';
                                  if (rewrittenMessage.trim()) {
                                    sendMessage('parent_b', rewrittenMessage);
                                    toast({
                                      title: "Message Sent",
                                      description: "Rewritten message sent successfully"
                                    });
                                  }
                                }}
                                className="text-xs"
                              >
                                Use This Message
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : null}
                    <div className="text-xs text-gray-500 text-center">
                      {formatTime(message.timestamp)}
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Input Area */}
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage('parent_b', parentBInput);
              }}
              className="flex gap-2"
            >
              <Input
                value={parentBInput}
                onChange={(e) => setParentBInput(e.target.value)}
                placeholder="Type a message..."
                className="flex-1"
                disabled={moderateMessageMutation.isPending}
              />
              <Button 
                type="submit" 
                size="sm"
                disabled={!parentBInput.trim() || moderateMessageMutation.isPending}
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>


    </div>
  );
}