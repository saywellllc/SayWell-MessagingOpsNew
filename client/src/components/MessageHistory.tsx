import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Search, Download, MessageSquare, Calendar as CalendarIcon, Filter, X, Sparkles, RefreshCw, Clock, AlertTriangle } from "lucide-react";
import { format, parseISO } from "date-fns";
import { toZonedTime, fromZonedTime } from "date-fns-tz";
import { phoneFormatToDisplay } from "../../../shared/phoneUtils";
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import saywellLogo from "@assets/SayWell_Square_Slogan_Transparent.png";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tooltip, TooltipProvider, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface Message {
  id: number;
  timestamp?: string;
  timestampEastern?: string;
  fromPhone: string;
  toPhone: string;
  originalMessage: string;
  finalMessage: string;
  moderationAction: string;
  status?: string;
  deliveryStatus?: string;
  direction?: string;
  isContextMessage?: boolean;
  matchType?: 'exact' | 'context-before' | 'context-after';
}

interface MessageHistoryProps {
  userPhone?: string;
  clientPhone?: string;
  title?: string;
  description?: string;
  enableAISearch?: boolean;
  enableKeywordSearch?: boolean;
  enablePDFExport?: boolean;
  className?: string;
}

export default function MessageHistory({
  userPhone,
  clientPhone,
  title = "Message History",
  description = "View and search your message history",
  enableAISearch = true,
  enableKeywordSearch = true,
  enablePDFExport = true,
  className = ""
}: MessageHistoryProps) {
  const [activeTab, setActiveTab] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [aiSearchInput, setAISearchInput] = useState('');
  const [aiSearchQuery, setAISearchQuery] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [customStartDate, setCustomStartDate] = useState<Date | undefined>(undefined);
  const [customEndDate, setCustomEndDate] = useState<Date | undefined>(undefined);
  const [isExporting, setIsExporting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedMessages, setSelectedMessages] = useState<Set<number>>(new Set());
  const [aiRelevanceThreshold] = useState(65);
  const [selectedTimezone, setSelectedTimezone] = useState(() => {
    try {
      return localStorage.getItem('saywell-timezone') || 'America/New_York';
    } catch {
      return 'America/New_York';
    }
  });
  const [showPhoneNamingDialog, setShowPhoneNamingDialog] = useState(false);
  const [phoneNames, setPhoneNames] = useState<Record<string, string>>({});

  // Persist timezone selection to localStorage
  const handleTimezoneChange = (timezone: string) => {
    setSelectedTimezone(timezone);
    try {
      localStorage.setItem('saywell-timezone', timezone);
    } catch (error) {
      console.warn('Failed to save timezone preference:', error);
    }
  };

  // Timezone options
  const timezoneOptions = [
    { value: 'America/New_York', label: 'Eastern (ET)' },
    { value: 'America/Chicago', label: 'Central (CT)' },
    { value: 'America/Denver', label: 'Mountain (MT)' },
    { value: 'America/Los_Angeles', label: 'Pacific (PT)' }
  ];

  const getTimezoneDisplayName = (timezone: string) => {
    const option = timezoneOptions.find(opt => opt.value === timezone);
    return option ? option.label : 'ET';
  };

  // Robust timezone-safe timestamp parsing function
  const parseTimestampForTimezone = (timestamp: string, targetTimezone: string) => {
    try {
      let utcDate;

      // Check for explicit UTC/offset indicators (Z or ±HH:MM)
      if (timestamp.includes('Z') || /[+-]\d{2}:\d{2}$/.test(timestamp)) {
        // ISO format with explicit UTC/offset - already absolute time
        utcDate = parseISO(timestamp);
      } else {
        // PostgreSQL format: "2025-08-13 00:48:35.441124" - stored as Eastern time
        // Parse directly as Eastern time string, convert to UTC
        const isoString = timestamp.replace(' ', 'T');
        utcDate = fromZonedTime(isoString, 'America/New_York');
      }

      // Convert from UTC to the target timezone
      return toZonedTime(utcDate, targetTimezone);
    } catch (error) {
      console.error('Date parsing error:', error, 'for timestamp:', timestamp);
      // Fallback: assume Eastern time
      const fallbackDate = new Date(timestamp.replace(' ', 'T'));
      return toZonedTime(fromZonedTime(fallbackDate, 'America/New_York'), targetTimezone);
    }
  };

  // Get DST-aware timezone abbreviation
  const getTzAbbrev = (date: Date, timezone: string) => {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        timeZoneName: 'short'
      }).formatToParts(date);
      const timeZonePart = parts.find(part => part.type === 'timeZoneName');
      return timeZonePart?.value || 'ET';
    } catch (error) {
      return 'ET'; // Fallback
    }
  };

  // Smart suggestion chips for common search scenarios
  const suggestionChips = [
    { label: "💰 Who paid for soccer fees?", query: "Who paid for soccer fees or sports expenses", category: "financial" },
    { label: "🏫 When is the school play?", query: "When is the school play or school events happening", category: "education" },
    { label: "📅 Can we switch weekends?", query: "Can we switch weekends or change the schedule", category: "logistics" },
    { label: "⚕️ Did you take him to the doctor?", query: "Did you take him to the doctor or medical appointments", category: "health" },
    { label: "🚨 Something happened at school", query: "Something happened at school or emergency situations", category: "urgent" },
    { label: "🚗 I'm running late for pickup", query: "I'm running late for pickup or transportation delays", category: "logistics" },
    { label: "🏖️ Summer vacation plans", query: "Summer vacation plans or holiday arrangements", category: "leisure" },
    { label: "⚠️ Examples of our son acting out", query: "Examples of our son acting up or acting out", category: "behavioral" }
  ];

  // Handle suggestion chip click
  const handleSuggestionClick = (query: string) => {
    setAISearchInput(query);
    // Auto-set to 7 days if no date range selected
    if (!dateRange) {
      setDateRange('7d');
    }
  };

  // Refresh handler
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refetchMessages();
      // If AI search is active, trigger a re-search with current query
      if (activeTab === 'ai' && aiSearchQuery) {
        // The AI search will automatically refetch due to dependency on messagesData
        // No additional action needed as the useQuery dependency will trigger
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  // Get message history
  const { data: messagesData, isLoading: messagesLoading, refetch: refetchMessages, isFetching: messagesFetching } = useQuery({
    queryKey: ['/api/messages', userPhone, clientPhone, dateRange, customStartDate?.toISOString(), customEndDate?.toISOString()],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (dateRange !== 'all') params.append('dateRange', dateRange);

      if (userPhone && !clientPhone) {
        // User message search or admin message search
        const isAdmin = window.location.pathname.includes('/adminsw') || window.location.pathname.includes('/message-search');

        if (isAdmin) {
          // Admin searching for any phone
          const now = new Date();
          let startDate, endDate;

          switch (dateRange) {
            case '7d':
              startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
              endDate = now;
              break;
            case '30d':
              startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
              endDate = now;
              break;
            case '90d':
              startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
              endDate = now;
              break;
            case 'custom':
              if (customStartDate && customEndDate) {
                startDate = customStartDate;
                // Set end date to end of day (23:59:59.999) to include all messages on the end date
                endDate = new Date(customEndDate);
                endDate.setHours(23, 59, 59, 999);
              } else if (customStartDate) {
                // Only start date selected - show from start date to now
                startDate = customStartDate;
                endDate = now;
              } else if (customEndDate) {
                // Only end date selected - show from 30 days before end date to end date
                endDate = new Date(customEndDate);
                endDate.setHours(23, 59, 59, 999);
                startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
              } else {
                startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); // Default to 30 days if custom dates not set
                endDate = now;
              }
              break;
            default:
              startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000); // 1 year
              endDate = now;
          }

          const response = await apiRequest('POST', '/api/admin/message-search/messages', {
            phone: userPhone,
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString(),
            includeContext: true
          });
          return response.json();
        } else {
          // Regular user search - calculate date range and provide startDate/endDate
          const now = new Date();
          let startDate, endDate;

          switch (dateRange) {
            case '7d':
              startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
              endDate = now;
              break;
            case '30d':
              startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
              endDate = now;
              break;
            case '90d':
              startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
              endDate = now;
              break;
            case 'custom':
              if (customStartDate && customEndDate) {
                startDate = customStartDate;
                // Set end date to end of day (23:59:59.999) to include all messages on the end date
                endDate = new Date(customEndDate);
                endDate.setHours(23, 59, 59, 999);
              } else if (customStartDate) {
                // Only start date selected - show from start date to now
                startDate = customStartDate;
                endDate = now;
              } else if (customEndDate) {
                // Only end date selected - show from 30 days before end date to end date
                endDate = new Date(customEndDate);
                endDate.setHours(23, 59, 59, 999);
                startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
              } else {
                startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); // Default to 30 days if custom dates not set
                endDate = now;
              }
              break;
            default:
              // For 'all' or any other value, get messages from the last 2 years
              startDate = new Date(now.getTime() - 2 * 365 * 24 * 60 * 60 * 1000);
              endDate = now;
          }

          const response = await apiRequest('POST', '/api/user/messages/search', {
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString()
          });
          return response.json();
        }
      } else if (clientPhone) {
        // Legal message search
        params.append('clientPhone', clientPhone);
        const response = await apiRequest('GET', `/api/legal/messages?${params.toString()}`);
        return response.json();
      }

      return { messages: [] };
    },
    enabled: !!(userPhone || clientPhone)
  });

  // AI Search functionality - only triggered manually, not automatically on date changes
  const { data: aiSearchData, isLoading: aiSearchLoading, refetch: refetchAISearch } = useQuery({
    queryKey: ['/api/ai-search-manual', aiSearchQuery, userPhone, clientPhone, aiRelevanceThreshold],
    queryFn: async () => {
      console.log(`🔍 AI SEARCH QUERY: Starting validation checks`);
      console.log(`   Query: "${aiSearchQuery}"`);
      console.log(`   DateRange: "${dateRange}"`);
      console.log(`   UserPhone: ${userPhone ? '[REDACTED]' : 'none'}`);
      console.log(`   ClientPhone: ${clientPhone ? '[REDACTED]' : 'none'}`);
      console.log(`   CustomStartDate: ${customStartDate?.toISOString() || 'none'}`);
      console.log(`   CustomEndDate: ${customEndDate?.toISOString() || 'none'}`);

      if (!aiSearchQuery.trim()) {
        console.log(`❌ AI SEARCH: No search query provided`);
        return { results: [] };
      }
      if (!dateRange) {
        console.log(`❌ AI SEARCH: No date range selected`);
        return { results: [] };
      }
      if (dateRange === 'custom' && (!customStartDate || !customEndDate)) {
        console.log(`❌ AI SEARCH: Custom date range selected but dates missing`);
        return { results: [] };
      }

      const isAdmin = window.location.pathname.includes('/adminsw') || window.location.pathname.includes('/message-search');
      const isLegal = window.location.pathname.includes('/legal/');

      if (userPhone && !clientPhone && isAdmin) {
        // Admin AI search - 365-day maximum
        const messages = messagesData?.messages || [];

        let startDate: Date, endDate: Date;
        const now = new Date();

        switch (dateRange) {
          case '7d':
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case '30d':
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case '90d':
            startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case 'custom':
            if (customStartDate && customEndDate) {
              startDate = customStartDate;
              endDate = new Date(customEndDate);
              endDate.setHours(23, 59, 59, 999);

              // Validate 365-day limit for admin AI search
              const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
              if (daysDiff > 365) {
                throw new Error('AI search is limited to 365-day periods for admin users');
              }
            } else {
              throw new Error('Custom date range requires both start and end dates');
            }
            break;
          default: // 'all'
            startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
            endDate = now;
        }

        const response = await apiRequest('POST', '/api/admin/message-search/ai-search', {
          query: aiSearchQuery,
          messages: messages,
          phone: userPhone,
          dateRange: { startDate, endDate }
        });
        return response.json();
      } else if (clientPhone && isLegal) {
        // Legal AI search - 365-day maximum, uses shared admin endpoint with legal authorization
        const messages = messagesData?.messages || [];

        console.log(`💼 LEGAL AI SEARCH: Starting for client [REDACTED] with ${messages.length} messages`);

        let startDate: Date, endDate: Date;
        const now = new Date();

        switch (dateRange) {
          case '7d':
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case '30d':
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case '90d':
            startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case 'custom':
            if (customStartDate && customEndDate) {
              startDate = customStartDate;
              endDate = new Date(customEndDate);
              endDate.setHours(23, 59, 59, 999);

              // Validate 365-day limit for legal AI search
              const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
              if (daysDiff > 365) {
                throw new Error('AI search is limited to 365-day periods for legal users');
              }
            } else {
              throw new Error('Custom date range requires both start and end dates');
            }
            break;
          default: // 'all'
            startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
            endDate = now;
        }

        console.log(`💼 LEGAL AI SEARCH: Date range ${Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))} days`);

        // Use shared admin AI search endpoint - it now handles legal authorization
        const response = await apiRequest('POST', '/api/admin/message-search/ai-search', {
          query: aiSearchQuery,
          messages: messages,
          phone: clientPhone,
          dateRange: { startDate, endDate }
        });
        
        const result = await response.json();
        console.log(`💼 LEGAL AI SEARCH: Completed, found ${result.results?.length || 0} results`);
        return result;
      } else if (userPhone && !clientPhone) {
        // User AI search - 30-day maximum
        const messages = messagesData?.messages || [];

        console.log(`🔍 FRONTEND AI SEARCH: Query="${aiSearchQuery}", dateRange="${dateRange}"`);
        console.log(`📊 FRONTEND AI SEARCH: Available messages=${messages.length}`);

        const now = new Date();
        let startDate: Date, endDate: Date;

        switch (dateRange) {
          case '7d':
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case '30d':
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            endDate = now;
            break;
          case 'custom':
            if (customStartDate && customEndDate) {
              startDate = customStartDate;
              endDate = new Date(customEndDate);
              endDate.setHours(23, 59, 59, 999);

              // Validate 30-day limit for user AI search
              const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
              if (daysDiff > 30) {
                throw new Error('AI search is limited to 30-day periods for regular users');
              }
            } else {
              throw new Error('Custom date range requires both start and end dates');
            }
            break;
          case '90d':
          case 'all':
          default:
            // For users, limit to 30 days even if they select 90d or all
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            endDate = now;
        }

        console.log(`📅 FRONTEND AI SEARCH: Date range ${startDate.toISOString()} to ${endDate.toISOString()}`);
        const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
        console.log(`📏 FRONTEND AI SEARCH: Date range = ${daysDiff} days`);

        console.log(`🚀 FRONTEND AI SEARCH: Making API request with ${messages.length} messages`);

        const response = await apiRequest('POST', '/api/user/messages/ai-search', {
          query: aiSearchQuery,
          messages: messages,
          dateRange: {
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString()
          },
          minRelevanceScore: aiRelevanceThreshold
        });

        const result = await response.json();
        console.log(`📥 FRONTEND AI SEARCH: API response received:`, result);
        console.log(`📊 FRONTEND AI SEARCH: Results count: ${result.results?.length || 0}`);

        return result;
      }

      return { results: [] };
    },
    enabled: false // Never auto-run, only when manually triggered
  });

  // Check if user has exceeded 30-day limit and show prominent error
  const showDateRangeError = useMemo(() => {
    const isAdmin = window.location.pathname.includes('/adminsw') || window.location.pathname.includes('/message-search');
    const isLegal = window.location.pathname.includes('/legal/');
    const isUser = userPhone && !clientPhone && !isAdmin && !isLegal;

    if (isUser && activeTab === 'ai') {
      if (dateRange === 'custom' && customStartDate && customEndDate) {
        const daysDiff = Math.ceil((customEndDate.getTime() - customStartDate.getTime()) / (1000 * 60 * 60 * 24));
        return daysDiff > 30;
      } else if (dateRange === '90d' || dateRange === 'all') {
        return true;
      }
      // For 7d, 30d, and valid custom ranges, don't show error
    }
    return false;
  }, [userPhone, clientPhone, activeTab, dateRange, customStartDate, customEndDate]);

  const filteredMessages = useMemo(() => {
    const baseMessages = activeTab === 'ai' ? aiSearchData?.results || [] : messagesData?.messages || [];

    // Apply real-time keyword filtering if there's search input
    if (searchInput.trim() && activeTab !== 'ai') {
      const searchTerm = searchInput.toLowerCase();
      return baseMessages.filter((message: Message) => {
        // Search in both original and final message content
        const originalText = (message.originalMessage || '').toLowerCase();
        const finalText = (message.finalMessage || '').toLowerCase();
        return originalText.includes(searchTerm) || finalText.includes(searchTerm);
      });
    }

    return baseMessages;
  }, [messagesData?.messages, aiSearchData?.results, activeTab, searchInput]);

  // Calculate message gaps for search results
  const messagesWithGaps = useMemo(() => {
    if (!filteredMessages.length || (!searchInput.trim() && activeTab !== 'ai')) {
      return filteredMessages;
    }

    const allMessages = messagesData?.messages || [];
    const result = [];

    for (let i = 0; i < filteredMessages.length; i++) {
      const currentMessage = filteredMessages[i];
      result.push(currentMessage);

      // Don't add gap after the last message
      if (i < filteredMessages.length - 1) {
        const nextMessage = filteredMessages[i + 1];

        // Find positions in the full message list
        const currentIndex = allMessages.findIndex((msg: Message) => msg.id === currentMessage.id);
        const nextIndex = allMessages.findIndex((msg: Message) => msg.id === nextMessage.id);

        if (currentIndex !== -1 && nextIndex !== -1) {
          const gap = Math.abs(currentIndex - nextIndex) - 1;
          if (gap > 0) {
            result.push({
              isGap: true,
              gapCount: gap,
              id: `gap-${currentMessage.id}-${nextMessage.id}`
            });
          }
        }
      }
    }

    return result;
  }, [filteredMessages, messagesData?.messages, searchInput, activeTab]);

  // Clear selections when filtered messages change
  const previousFilteredLength = useMemo(() => filteredMessages.length, [filteredMessages.length]);
  const [lastFilteredLength, setLastFilteredLength] = useState(0);

  if (previousFilteredLength !== lastFilteredLength) {
    setSelectedMessages(new Set());
    setLastFilteredLength(previousFilteredLength);
  }

  // Selection handlers
  const handleSelectAll = () => {
    setSelectedMessages(new Set(filteredMessages.map((m: Message) => m.id)));
  };

  const handleDeselectAll = () => {
    setSelectedMessages(new Set());
  };

  const handleToggleMessage = (messageId: number) => {
    const newSelected = new Set(selectedMessages);
    if (newSelected.has(messageId)) {
      newSelected.delete(messageId);
    } else {
      newSelected.add(messageId);
    }
    setSelectedMessages(newSelected);
  };

  const selectedCount = selectedMessages.size;
  const isAllSelected = filteredMessages.length > 0 && selectedMessages.size === filteredMessages.length;

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case 'delivered': return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
      case 'sent': return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300';
      case 'failed': return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300';
      case 'undelivered': return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
    }
  };

  // Get unique phone numbers from selected messages
  const getUniquePhoneNumbers = () => {
    if (selectedMessages.size === 0) return [];
    const selectedMessagesList = filteredMessages.filter((m: Message) => selectedMessages.has(m.id));
    const phoneNumbers = new Set<string>();

    selectedMessagesList.forEach((message: Message) => {
      phoneNumbers.add(message.fromPhone);
      phoneNumbers.add(message.toPhone);
    });

    return Array.from(phoneNumbers);
  };

  // Format phone number with name for display in PDF
  const formatPhoneWithName = (phone: string) => {
    const formattedPhone = phoneFormatToDisplay(phone);
    const name = phoneNames[phone];
    return name ? `${formattedPhone} (${name})` : formattedPhone;
  };

  // Initialize phone names dialog
  const initializePhoneNamingDialog = () => {
    const uniquePhones = getUniquePhoneNumbers();
    const initialNames: Record<string, string> = {};

    // Preserve existing names, initialize new ones as empty
    uniquePhones.forEach(phone => {
      initialNames[phone] = phoneNames[phone] || '';
    });

    setPhoneNames(initialNames);
    setShowPhoneNamingDialog(true);
  };

  const exportToPDF = async () => {
    if (selectedMessages.size === 0) return;

    setIsExporting(true);
    try {
      // Filter messages to only export selected ones
      const selectedMessagesList = filteredMessages.filter((m: Message) => selectedMessages.has(m.id));

      // Get unique dates from selected messages (timezone-aware)
      const selectedDates = new Set<string>();
      selectedMessagesList.forEach((message: Message) => {
        const timestamp = message.timestamp || message.timestampEastern;
        if (timestamp) {
          const zonedTime = parseTimestampForTimezone(timestamp, selectedTimezone);
          const date = format(zonedTime, 'yyyy-MM-dd'); // Use consistent date format
          selectedDates.add(date);
        }
      });

      // Get all messages from selected dates from the full message list (timezone-aware)
      // Only include messages that were actually sent or approved for sending
      const allMessagesFromSelectedDates = (messagesData?.messages || []).filter((message: any) => {
        // Exclude only messages that are pending approval (not yet approved by user)
        // approved_pendingSend means user approved it, so include those
        if (message.deliveryStatus === 'queued' ||
            message.deliveryStatus === 'pending') {
          return false;
        }

        const timestamp = message.timestamp || message.timestampEastern;
        if (!timestamp) return false;
        const zonedTime = parseTimestampForTimezone(timestamp, selectedTimezone);
        const messageDate = format(zonedTime, 'yyyy-MM-dd'); // Use consistent date format
        return selectedDates.has(messageDate);
      });

      const pdf = new jsPDF({
        orientation: 'landscape', // Use landscape for better spreadsheet layout
        unit: 'mm',
        format: 'a4',
        putOnlyUsedFonts: true,
        compress: true
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 15;
      let yPosition = margin + 20;

      // Preload logo at full resolution; compute display size in **mm**
      let logoImg: HTMLImageElement | null = null;
      let logoWidthMm = 0;
      const logoHeightMm = 10; // how tall you want it to appear in the PDF header

      try {
        const img = new Image();
        img.src = saywellLogo; // bundler resolves to URL

        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Logo failed to load'));
        });

        logoImg = img;
        logoWidthMm = (img.naturalWidth / img.naturalHeight) * logoHeightMm;
      } catch {
        logoImg = null;
      }


      // Track page numbers
      let currentPage = 1;
      const getTotalPages = () => pdf.getNumberOfPages();

      // Helper function to add page header with logo and page numbers
      const addPageHeader = () => {
        const headerHeight = 15;

        // Draw header background
        pdf.setFillColor(248, 249, 250); // Light gray background
        pdf.rect(margin, margin, pageWidth - 2 * margin, headerHeight, 'F');

        // Add border around header
        pdf.setDrawColor(200, 200, 200);
        pdf.rect(margin, margin, pageWidth - 2 * margin, headerHeight, 'S');

        // Add SayWell logo or fallback
        if (logoImg) {
          pdf.addImage(logoImg, 'PNG', margin + 2, margin + 2.5, logoWidthMm, logoHeightMm);
        } else {
          // Fallback to text logo ...
          pdf.setFillColor(59, 130, 246); // Blue color
          pdf.circle(margin + 8, margin + 7.5, 5, 'F');
          pdf.setTextColor(255, 255, 255);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8);
          pdf.text('SW', margin + 6, margin + 9);
        }

        // Header text
        pdf.setTextColor(0, 0, 0);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(14);

        // Include client/user name if available
        const phoneToDisplay = clientPhone || userPhone;
        const formattedPhone = phoneToDisplay ? phoneFormatToDisplay(phoneToDisplay) : null;
        const headerText = formattedPhone ? `SayWell Message Export - ${formattedPhone}` : 'SayWell Message Export';
        pdf.text(headerText, margin + 20, margin + 9);

        // Date and time (right-aligned) 
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        const now = new Date();
        const zonedExportTime = toZonedTime(now, selectedTimezone);
        const exportTime = format(zonedExportTime, 'MM/dd/yy hh:mm:ss a');
        const timezoneAbbrev = getTzAbbrev(zonedExportTime, selectedTimezone);
        const textWidth = pdf.getTextWidth(`Generated: ${exportTime} (${timezoneAbbrev})`);
        pdf.text(`Generated: ${exportTime} (${timezoneAbbrev})`, pageWidth - margin - textWidth, margin + 9);

        return margin + headerHeight + 5; // Return new Y position
      };

      // Helper function to add page numbers after all content is added
      const addPageNumbers = () => {
        const totalPages = getTotalPages();
        for (let i = 1; i <= totalPages; i++) {
          pdf.setPage(i);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8);
          pdf.setTextColor(100, 100, 100);
          const pageText = `Page ${i} of ${totalPages}`;
          const textWidth = pdf.getTextWidth(pageText);
          pdf.text(pageText, pageWidth - margin - textWidth, pageHeight - 5);
        }
      };

      // Helper function to add spreadsheet row with delivery status
      const addSpreadsheetRow = (date: string, time: string, from: string, to: string, message: string, delivery: string = '', isHeader = false) => {
        const colWidths = [23, 23, 34, 34, 126, 27]; // Reduced message column to fit within print margins (total: 263mm)
        const texts = [date, time, from, to, message, delivery];
        let xPosition = margin;

        // Calculate dynamic row height based on message content
        const rowHeight = calculateRowHeight(message, isHeader);

        // First pass: Draw all backgrounds and borders
        texts.forEach((text, index) => {
          // Draw cell background only for headers
          if (isHeader) {
            pdf.setFillColor(59, 130, 246); // Blue header background
            pdf.rect(xPosition, yPosition - 2, colWidths[index], rowHeight, 'F');
          }

          // Draw cell border
          pdf.setDrawColor(200, 200, 200);
          pdf.rect(xPosition, yPosition - 2, colWidths[index], rowHeight, 'S');

          xPosition += colWidths[index];
        });

        // Second pass: Add all text
        xPosition = margin; // Reset position
        texts.forEach((text, index) => {
          // Set text properties
          if (isHeader) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(10);
            pdf.setTextColor(255, 255, 255); // White text for header
          } else {
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(8);
            pdf.setTextColor(0, 0, 0); // Black text for data
          }

          const maxWidth = colWidths[index] - 3;
          let displayText = text || ''; // Ensure we have a string

          // Special handling for message column (index 4) to display multiple lines
          if (index === 4 && !isHeader && displayText) {
            // Handle embedded newlines by processing each paragraph separately
            const paragraphs = displayText.split('\n');
            let currentLineIndex = 0;

            paragraphs.forEach(paragraph => {
              if (paragraph.trim()) {
                const wrappedLines = pdf.splitTextToSize(paragraph, maxWidth);
                wrappedLines.forEach((line: string) => {
                  if (line.trim()) {
                    const lineY = yPosition + 2 + (currentLineIndex * 4); // 4 units between lines
                    pdf.text(line, xPosition + 1.5, lineY);
                    currentLineIndex++;
                  }
                });
              } else {
                // Empty line for line break
                currentLineIndex++;
              }
            });
          } else {
            // For other columns, use single line with truncation if needed
            const wrappedText = pdf.splitTextToSize(displayText, maxWidth);
            const textToDisplay = wrappedText[0] || '';

            // Add the text - ensure we have text to display
            if (textToDisplay.trim()) {
              pdf.text(textToDisplay, xPosition + 1.5, yPosition + 2);
            }
          }

          xPosition += colWidths[index];
        });

        yPosition += rowHeight;
      };

      // Helper function to calculate row height based on message content
      const calculateRowHeight = (message: string, isHeader = false) => {
        if (isHeader) return 8;
        if (!message) return 6;

        // Set font for accurate text measurement - MUST match rendering font settings exactly
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);

        const colWidths = [22, 22, 34, 34, 110, 26];
        const messageMaxWidth = colWidths[4] - 3; // Message column width minus padding

        // Handle embedded newlines by processing each paragraph separately
        const paragraphs = message.split('\n');
        let totalLines = 0;

        paragraphs.forEach(paragraph => {
          if (paragraph.trim()) {
            const wrappedLines = pdf.splitTextToSize(paragraph, messageMaxWidth);
            totalLines += wrappedLines.length;
          } else {
            // Empty line for line break
            totalLines += 1;
          }
        });

        // Calculate height based on number of lines (4 units per line + 2 for padding)
        return Math.max(6, (totalLines * 4) + 2);
      };

      // Helper function to check if new page is needed with dynamic height
      const checkNewPage = (addHeader = true, requiredHeight = 0) => {
        if (yPosition + requiredHeight > pageHeight - 25) {
          pdf.addPage();
          if (addHeader) {
            yPosition = addPageHeader();
          } else {
            yPosition = margin + 20;
          }
          return true;
        }
        return false;
      };

      // Add header to first page
      yPosition = addPageHeader();

      // SECTION 1: SELECTED MESSAGES FOR EXPORT
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(16);
      pdf.setTextColor(59, 130, 246); // Blue color for section titles
      pdf.text('Selected Messages For Export', margin, yPosition);
      yPosition += 8;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);

      // Calculate hidden message counts
      pdf.text(`Selected Messages: ${selectedMessagesList.length}`, margin, yPosition);
      yPosition += 10;
      
      // Table header for section 1  
      const sampleDate = new Date();
      const timezoneAbbrev = getTzAbbrev(sampleDate, selectedTimezone);
      addSpreadsheetRow(`Date (${timezoneAbbrev})`, `Time (${timezoneAbbrev})`, 'From', 'To', 'Message', 'Delivery', true);

      // Add selected messages with omitted message indicators
      const allMessages = messagesData?.messages || [];

      // Sort both lists by timestamp for proper ordering
      const sortedAllMessages = allMessages.sort((a: any, b: any) => {
        const timeA = new Date(a.timestamp || a.timestampEastern || 0).getTime();
        const timeB = new Date(b.timestamp || b.timestampEastern || 0).getTime();
        return timeA - timeB;
      });

      const sortedSelectedMessages = selectedMessagesList.sort((a: any, b: any) => {
        const timeA = new Date(a.timestamp || a.timestampEastern || 0).getTime();
        const timeB = new Date(b.timestamp || b.timestampEastern || 0).getTime();
        return timeA - timeB;
      });

      for (let i = 0; i < sortedSelectedMessages.length; i++) {
        const message = sortedSelectedMessages[i];

        // Check for omitted messages before this selected message
        if (i > 0) {
          const previousMessage = sortedSelectedMessages[i - 1];
          const currentIndex = sortedAllMessages.findIndex((msg: any) => msg.id === message.id);
          const previousIndex = sortedAllMessages.findIndex((msg: any) => msg.id === previousMessage.id);

          if (currentIndex !== -1 && previousIndex !== -1) {
            const omittedCount = currentIndex - previousIndex - 1;
            if (omittedCount > 0) {
              // Add omitted message indicator row
              const omittedRowHeight = 6; // Standard row height for indicator
              checkNewPage(true, omittedRowHeight);

              // Use light gray styling for omitted message row
              pdf.setFillColor(248, 249, 250); // Very light gray background
              pdf.rect(margin, yPosition - 2, pageWidth - 2 * margin, omittedRowHeight, 'F');
              pdf.setDrawColor(200, 200, 200);
              pdf.rect(margin, yPosition - 2, pageWidth - 2 * margin, omittedRowHeight, 'S');

              pdf.setFont('helvetica', 'italic');
              pdf.setFontSize(9);
              pdf.setTextColor(100, 100, 100); // Gray text
              const omittedText = `${omittedCount} message${omittedCount === 1 ? '' : 's'} omitted`;
              const textWidth = pdf.getTextWidth(omittedText);
              pdf.text(omittedText, (pageWidth / 2) - (textWidth / 2), yPosition + 2);

              yPosition += omittedRowHeight;
            }
          }
        }

        // Add the selected message
        const selectedMessageText = message.finalMessage || message.originalMessage || '';
        const requiredHeight = calculateRowHeight(selectedMessageText, false);
        checkNewPage(true, requiredHeight);

        const timestamp = message.timestamp || message.timestampEastern;
        let date = '';
        let time = '';

        if (timestamp) {
          try {
            const zonedTime = parseTimestampForTimezone(timestamp, selectedTimezone);
            date = format(zonedTime, 'MM/dd/yy');
            time = format(zonedTime, 'hh:mm:ss a');
          } catch (error) {
            console.error('Date parsing error in PDF export (section 1):', error, 'for timestamp:', timestamp);
            date = timestamp.split(' ')[0] || '';
            time = timestamp.split(' ')[1] || '';
          }
        }

        const deliveryStatus = message.deliveryStatus || message.status || 'sent';

        addSpreadsheetRow(date, time, formatPhoneWithName(message.fromPhone), formatPhoneWithName(message.toPhone), selectedMessageText, deliveryStatus);
      }

      // PAGE BREAK
      pdf.addPage();
      yPosition = addPageHeader();

      // SECTION 2: ALL MESSAGES FROM SELECTED MESSAGE DAYS
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(16);
      pdf.setTextColor(59, 130, 246); // Blue color for section titles
      pdf.text('All Messages From Selected Message Days', margin, yPosition);
      yPosition += 8;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);

      // Calculate hidden message counts for section 2
      const totalMessagesInDateRange = (messagesData?.messages || []).filter((message: any) => {
        const timestamp = message.timestamp || message.timestampEastern;
        if (!timestamp) return false;
        const messageDate = new Date(timestamp).toDateString();
        return selectedDates.has(messageDate);
      }).length;

      const hiddenFromSection2 = Math.max(0, totalMessagesInDateRange - allMessagesFromSelectedDates.length);

      pdf.text(`Context Messages: ${allMessagesFromSelectedDates.length} messages from ${selectedDates.size} day(s)`, margin, yPosition);
      yPosition += 5;
      if (hiddenFromSection2 > 0) {
        pdf.text(`Hidden Messages: ${hiddenFromSection2} (filtered from selected dates)`, margin, yPosition);
        yPosition += 5;
      }

      // Format dates nicely
      const formattedDates = Array.from(selectedDates).map(date => 
        new Date(date).toLocaleDateString('en-US', { 
          weekday: 'short', 
          year: 'numeric', 
          month: 'short', 
          day: 'numeric' 
        })
      ).join(', ');
      pdf.text(`Dates: ${formattedDates}`, margin, yPosition);
      yPosition += 10;

      // Table header for section 2
      addSpreadsheetRow(`Date (${timezoneAbbrev})`, `Time (${timezoneAbbrev})`, 'From', 'To', 'Message', 'Delivery', true);

      // Add all messages from selected dates (sorted by timestamp)
      const sortedContextMessages = allMessagesFromSelectedDates.sort((a: any, b: any) => {
        const timeA = new Date(a.timestamp || a.timestampEastern || 0).getTime();
        const timeB = new Date(b.timestamp || b.timestampEastern || 0).getTime();
        return timeA - timeB;
      });

      for (const message of sortedContextMessages) {
        const contextMessageText = message.finalMessage || message.originalMessage || '';
        const requiredHeight = calculateRowHeight(contextMessageText, false);
        checkNewPage(true, requiredHeight);

        const timestamp = message.timestamp || message.timestampEastern;
        let date = '';
        let time = '';

        if (timestamp) {
          try {
            // Handle both ISO format and PostgreSQL timestamp format
            let parsedDate;
            if (timestamp.includes('T')) {
              // ISO format (already UTC)
              parsedDate = parseISO(timestamp);
            } else {
              // PostgreSQL format: "2025-08-13 00:48:35.441124"
              // This is stored as Eastern time, so parse it as Eastern first
              const tempDate = new Date(timestamp);
              parsedDate = toZonedTime(tempDate, 'America/New_York');
            }
            const zonedTime = toZonedTime(parsedDate, selectedTimezone);
            date = format(zonedTime, 'MM/dd/yy');
            time = format(zonedTime, 'hh:mm:ss a');
          } catch (error) {
            console.error('Date parsing error in PDF export (section 2):', error, 'for timestamp:', timestamp);
            date = timestamp.split(' ')[0] || '';
            time = timestamp.split(' ')[1] || '';
          }
        }

        const deliveryStatus = message.deliveryStatus || message.status || 'sent';

        addSpreadsheetRow(date, time, formatPhoneWithName(message.fromPhone), formatPhoneWithName(message.toPhone), contextMessageText, deliveryStatus);
      }

      // Add page numbers to all pages
      addPageNumbers();

      // Save the PDF
      const filename = `saywell_messages_${userPhone || clientPhone}_${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(filename);
    } catch (error) {
      console.error('PDF export failed:', error);
    } finally {
      setIsExporting(false);
    }
  };

  const handleSearch = (searchType: 'keyword' | 'ai') => {
    if (searchType === 'keyword') {
      setActiveTab('all');
    } else {
      setActiveTab('ai');
    }
  };

  const clearSearch = () => {
    setSearchInput('');
    setAISearchInput('');
    setAISearchQuery('');
    setActiveTab('all');
  };

  const handleAISearch = async () => {
    if (aiSearchInput.trim()) {
      console.log(`🔍 AI SEARCH TRIGGER: Starting search for "${aiSearchInput.trim()}"`);
      console.log(`📅 AI SEARCH TRIGGER: Current dateRange = "${dateRange}"`);
      console.log(`📊 AI SEARCH TRIGGER: Messages available = ${messagesData?.messages?.length || 0}`);
      
      // Set the query and tab first
      setAISearchQuery(aiSearchInput.trim());
      setActiveTab('ai');
      
      // Use setTimeout to ensure state updates are processed before refetch
      setTimeout(() => {
        refetchAISearch();
      }, 100);
    }
  };

  const handleAISearchKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleAISearch();
    }
  };



  if (messagesLoading) {
    return (
      <Card className={className}>
        <CardContent className="flex items-center justify-center py-8">
          <div className="text-center">Loading message history...</div>
        </CardContent>
      </Card>
    );
  }

  return (
    <TooltipProvider>
      <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5" />
              {title}
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={handleRefresh}
              disabled={isRefreshing || messagesFetching}
              size="sm"
              variant="outline"
              className="flex items-center gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${(isRefreshing || messagesFetching) ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Date Range - Common for all searches */}
        <div>
          <Label htmlFor="dateRange">Date Range</Label>
          <Select value={dateRange} onValueChange={setDateRange}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Time</SelectItem>
              <SelectItem value="7d">Last 7 Days</SelectItem>
              <SelectItem value="30d">Last 30 Days</SelectItem>
              <SelectItem value="90d">Last 90 Days</SelectItem>
              <SelectItem value="custom">Custom Range</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Custom Date Range Picker */}
        {dateRange === 'custom' && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Start Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={`w-full justify-start text-left font-normal ${!customStartDate ? 'text-muted-foreground' : ''}`}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {customStartDate ? format(customStartDate, 'MMM dd, yyyy') : 'Pick start date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={customStartDate}
                    onSelect={(date) => {
                      setCustomStartDate(date);
                      // Auto-set end date to 30 days later if no end date is selected
                      if (date && !customEndDate) {
                        const endDate = new Date(date);
                        endDate.setDate(endDate.getDate() + 30);
                        setCustomEndDate(endDate);
                      }
                    }}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div>
              <Label>End Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={`w-full justify-start text-left font-normal ${!customEndDate ? 'text-muted-foreground' : ''}`}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {customEndDate ? format(customEndDate, 'MMM dd, yyyy') : 'Pick end date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={customEndDate}
                    onSelect={setCustomEndDate}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>
        )}

        {/* Timezone Selector */}
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-gray-500 dark:text-gray-400" />
          <Label htmlFor="timezone-select" className="text-sm font-medium">Timezone:</Label>
          <Select value={selectedTimezone} onValueChange={handleTimezoneChange}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {timezoneOptions.map((tz) => (
                <SelectItem key={tz.value} value={tz.value}>
                  {tz.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Search and Filters */}
        <div className="space-y-4">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="all">Keyword Search</TabsTrigger>
              {enableAISearch && (
                <TabsTrigger value="ai" className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  AI Search
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="all" className="space-y-4">
              {enableKeywordSearch && (
                <div className="flex gap-2">
                  <div className="flex-1">
                    <Label htmlFor="search">Keyword Search</Label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                      <Input
                        id="search"
                        placeholder="Search message content..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        className="pl-10"
                      />
                      {searchInput && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={clearSearch}
                          className="absolute right-2 top-1/2 transform -translate-y-1/2 p-0 h-6 w-6"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>

            {enableAISearch && (
              <TabsContent value="ai" className="space-y-4">
                <div>
                  <Label htmlFor="aiSearch">AI Search</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Sparkles className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                      <Input
                        id="aiSearch"
                        placeholder="Ask about your messages (e.g., 'messages about school events')"
                        value={aiSearchInput}
                        onChange={(e) => setAISearchInput(e.target.value)}
                        onKeyPress={handleAISearchKeyPress}
                        className="pl-10"
                      />
                      {aiSearchInput && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={clearSearch}
                          className="absolute right-2 top-1/2 transform -translate-y-1/2 p-0 h-6 w-6"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            onClick={handleAISearch}
                            disabled={(() => {
                              const isAdmin = window.location.pathname.includes('/adminsw') || window.location.pathname.includes('/message-search');
                              const isLegal = window.location.pathname.includes('/legal/');
                              const isUser = userPhone && !clientPhone && !isAdmin && !isLegal;

                              if (isUser) {
                                if (dateRange === 'custom' && customStartDate && customEndDate) {
                                  const daysDiff = Math.ceil((customEndDate.getTime() - customStartDate.getTime()) / (1000 * 60 * 60 * 24));
                                  if (daysDiff > 30) return true;
                                } else if (dateRange === '90d' || dateRange === 'all') {
                                  return true;
                                }
                              }

                              // Add validation for custom dates being properly selected
                              if (dateRange === 'custom' && (!customStartDate || !customEndDate)) {
                                return true;
                              }

                              return aiSearchLoading || !aiSearchInput.trim() || !messagesData?.messages?.length;
                            })()}
                            className="shrink-0"
                          >
                            {aiSearchLoading ? (
                              <>
                                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                Searching...
                              </>
                            ) : (
                              <>
                                <Search className="h-4 w-4 mr-2" />
                                Search
                              </>
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {(() => {
                            const isAdmin = window.location.pathname.includes('/adminsw') || window.location.pathname.includes('/message-search');
                            const isLegal = window.location.pathname.includes('/legal/');
                            const isUser = userPhone && !clientPhone && !isAdmin && !isLegal;

                            if (isUser) {
                              if (dateRange === 'custom' && customStartDate && customEndDate) {
                                const daysDiff = Math.ceil((customEndDate.getTime() - customStartDate.getTime()) / (1000 * 60 * 60 * 24));
                                if (daysDiff > 30) return "AI search must be restricted to a 30-day window";
                              } else if (dateRange === '90d' || dateRange === 'all') {
                                return "AI search must be restricted to a 30-day window";
                              }
                            }

                            if (aiSearchLoading) return "Searching...";
                            if (!aiSearchInput.trim()) return "Enter a search query";
                            if (!messagesData?.messages?.length) return "No messages available to search";

                            return "Search your messages";
                          })()}
                        </TooltipContent>
                      </Tooltip>
                  </div>

                  {/* AI Search Limit Info */}
                  {showDateRangeError && (
                    <Alert
                      variant="destructive"
                      className="mt-2 p-3 flex items-start md:items-center gap-2
                                 [&>svg]:static [&>svg+div]:translate-y-0 [&>svg~*]:pl-0"
                    >
                      <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5 md:mt-0 self-start" />
                      <AlertDescription className="font-bold text-base leading-snug md:leading-normal flex-1 min-w-0">
                        AI search is limited to a maximum 30-day window. Please adjust your date range.
                      </AlertDescription>
                    </Alert>
                  )}



                  {/* Smart Suggestion Chips */}
                  <div>
                    <Label className="text-sm font-medium mb-2 mt-4 block">Quick Search Suggestions</Label>
                    <div className="flex flex-wrap gap-2">
                      {suggestionChips.map((chip, index) => {
                        const isSelected = aiSearchInput === chip.query;
                        return (
                          <Button
                            key={index}
                            variant={isSelected ? "default" : "outline"}
                            size="sm"
                            onClick={() => handleSuggestionClick(chip.query)}
                            className={`text-xs h-8 px-3 rounded-full transition-all ${
                              isSelected 
                                ? 'bg-blue-600 text-white hover:bg-blue-700' 
                                : 'hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 dark:hover:bg-blue-950 dark:hover:text-blue-300'
                            }`}
                          >
                            {chip.label}
                          </Button>
                        );
                      })}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Click any suggestion to search for specific co-parenting scenarios and questions. Date range will auto-select if needed.
                    </div>
                  </div>



                  {aiSearchQuery && !aiSearchLoading && (
                    <div className="text-sm text-gray-600 dark:text-gray-400 mt-2">
                      Searching for: "{aiSearchQuery}"
                    </div>
                  )}
                  {aiSearchLoading && (
                    <div className="text-sm text-blue-600 dark:text-blue-400 mt-2">
                      AI is analyzing your messages...
                    </div>
                  )}
                  <div className="text-xs text-gray-500 dark:text-gray-500 mt-2">
                    AI search analyzes message content and context to find relevant conversations. It can understand implicit references and conversation threads, not just direct keyword matches.
                  </div>
                </div>
              </TabsContent>
            )}
          </Tabs>
        </div>

        {/* Selection Controls */}
        {filteredMessages.length > 0 && (
          <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
            <div className="flex items-center gap-4">
              <Checkbox
                id="select-all"
                checked={isAllSelected}
                onCheckedChange={(checked) => {
                  if (checked) {
                    handleSelectAll();
                  } else {
                    handleDeselectAll();
                  }
                }}
              />
              <Label htmlFor="select-all" className="text-sm font-medium">
                Select All ({filteredMessages.length})
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleSelectAll}
                disabled={isAllSelected}
              >
                Select All
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDeselectAll}
                disabled={selectedMessages.size === 0}
              >
                Deselect All
              </Button>
              <div className="flex items-center gap-2">
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  {selectedCount} selected
                </div>
                {enablePDFExport && selectedCount > 0 && (
                  <Dialog open={showPhoneNamingDialog} onOpenChange={setShowPhoneNamingDialog}>
                    <DialogTrigger asChild>
                      <Button
                        onClick={initializePhoneNamingDialog}
                        disabled={isExporting}
                        size="sm"
                        className="flex items-center gap-2"
                      >
                        <Download className="h-4 w-4" />
                        {isExporting ? 'Exporting...' : 'Export PDF'}
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                      <DialogHeader>
                        <DialogTitle>Assign Names to Phone Numbers</DialogTitle>
                        <DialogDescription>
                          Optionally assign names to phone numbers for easier identification in the PDF export. 
                          Names will appear in parentheses after the phone number (e.g., "555-123-4567 (John Smith)").
                        </DialogDescription>
                      </DialogHeader>

                      <div className="space-y-4">
                        {getUniquePhoneNumbers().map((phone) => (
                          <div key={phone} className="grid grid-cols-2 gap-4 items-center">
                            <div className="text-sm font-medium">
                              {phoneFormatToDisplay(phone)}
                            </div>
                            <Input
                              placeholder="Enter name (optional)"
                              value={phoneNames[phone] || ''}
                              onChange={(e) => setPhoneNames(prev => ({
                                ...prev,
                                [phone]: e.target.value
                              }))}
                            />
                          </div>
                        ))}
                      </div>

                      <DialogFooter>
                        <Button
                          variant="outline"
                          onClick={() => setShowPhoneNamingDialog(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={() => {
                            setShowPhoneNamingDialog(false);
                            exportToPDF();
                          }}
                          disabled={isExporting}
                          className="flex items-center gap-2"
                        >
                          <Download className="h-4 w-4" />
                          {isExporting ? 'Exporting...' : 'Export PDF'}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Message Results */}
        <div className="space-y-3">
          {filteredMessages.length > 0 ? (
            <div className="border rounded-lg bg-white dark:bg-gray-900">
              {/* Timezone Note */}
              <div className="px-3 py-2 bg-blue-50 dark:bg-blue-950 border-b text-xs text-blue-700 dark:text-blue-300 text-center">
                All times shown in {getTimezoneDisplayName(selectedTimezone)} timezone
              </div>

              {/* Table Header */}
              <div className="grid grid-cols-12 gap-2 p-3 bg-gray-50 dark:bg-gray-800 border-b text-sm font-medium text-gray-700 dark:text-gray-300">
                <div className="col-span-1 flex items-center justify-center">
                  <Checkbox
                    id="select-all-header"
                    checked={isAllSelected}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        handleSelectAll();
                      } else {
                        handleDeselectAll();
                      }
                    }}
                  />
                </div>
                <div className="col-span-2 md:col-span-2">Date/Time</div>
                <div className="col-span-2 md:col-span-2 min-w-0">From</div>
                <div className="col-span-2 md:col-span-2 min-w-0">To</div>
                <div className="col-span-5 md:col-span-5">Message</div>
              </div>

              {/* Message Rows */}
              <div className="max-h-96 overflow-y-auto">
                {messagesWithGaps.map((item: any) => {
                  // Handle gap indicators
                  if (item.isGap) {
                    return (
                      <div
                        key={item.id}
                        className="grid grid-cols-12 gap-2 p-2 border-b border-dashed border-gray-300 dark:border-gray-600 bg-gray-25 dark:bg-gray-900"
                      >
                        <div className="col-span-12 text-center text-xs text-gray-500 dark:text-gray-400 italic">
                          {item.gapCount === 1 
                            ? "1 message not shown" 
                            : `${item.gapCount} messages not shown`
                          }
                        </div>
                      </div>
                    );
                  }

                  // Handle regular messages
                  const message: Message = item;
                  const timestamp = message.timestamp || message.timestampEastern;
                  return (
                    <div
                      key={message.id}
                      className={`grid grid-cols-12 gap-2 p-3 border-b last:border-b-0 hover:bg-gray-50 dark:hover:bg-gray-800 ${
                        selectedMessages.has(message.id) ? 'bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <div className="col-span-1 flex items-center justify-center">
                        <Checkbox
                          id={`message-${message.id}`}
                          checked={selectedMessages.has(message.id)}
                          onCheckedChange={() => handleToggleMessage(message.id)}
                        />
                      </div>

                      {/* Date/Time */}
                      <div className="col-span-2 md:col-span-2 text-sm text-gray-900 dark:text-gray-100">
                        {timestamp ? (() => {
                          const zonedTime = parseTimestampForTimezone(timestamp, selectedTimezone);
                          return format(zonedTime, 'MM/dd/yy hh:mm:ss a');
                        })() : 'Unknown'}
                      </div>

                      {/* From Phone */}
                      <div className="col-span-2 md:col-span-2 text-sm text-gray-900 dark:text-gray-100 min-w-0 break-all">
                        <div className="truncate" title={message.fromPhone}>
                          {phoneFormatToDisplay(message.fromPhone)}
                          {phoneNames[message.fromPhone] && (
                            <span className="text-gray-500 dark:text-gray-400 ml-1">
                              ({phoneNames[message.fromPhone]})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* To Phone */}
                      <div className="col-span-2 md:col-span-2 text-sm text-gray-900 dark:text-gray-100 min-w-0 break-all">
                        <div className="truncate" title={message.toPhone}>
                          {phoneFormatToDisplay(message.toPhone)}
                          {phoneNames[message.toPhone] && (
                            <span className="text-gray-500 dark:text-gray-400 ml-1">
                              ({phoneNames[message.toPhone]})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Message Content - Always show final message only */}
                      <div className="col-span-5 md:col-span-5 text-sm text-gray-900 dark:text-gray-100">
                        {message.finalMessage || message.originalMessage}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              {activeTab === 'ai' && aiSearchQuery 
                ? aiSearchLoading 
                  ? 'Searching...' 
                  : 'No messages found for your search'
                : searchInput || dateRange !== 'all'
                  ? 'No messages match your filters'
                  : 'No messages found'
              }
            </div>
          )}
        </div>

        {/* Results Summary */}
        {filteredMessages.length > 0 && (
          <div className="text-sm text-gray-600 dark:text-gray-400 text-center space-y-1">
            <div>
              Showing {filteredMessages.length} message{filteredMessages.length !== 1 ? 's' : ''}
              {activeTab === 'ai' && aiSearchQuery && ` for "${aiSearchQuery}"`}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-500">
              All times displayed in {getTimezoneDisplayName(selectedTimezone)} timezone
            </div>
          </div>
        )}
      </CardContent>
      </Card>
    </TooltipProvider>
  );
}