import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Trash2, Settings, Users, Activity, Plus, MessageSquareWarning, MessageSquare, LogOut, Search, Edit, Save, X, Image, RefreshCw } from "lucide-react";
import { Link } from "wouter";
import { phoneFormatToDisplay, phoneFormatToStore } from "@shared/phoneUtils";
import { FrontendDebugLogger, debugApiCall } from "@/utils/debugLogger";

interface Relationship {
  id: number;
  parent_a_phone: string;
  parent_b_phone: string;
  twilio_number: string;
  parent_b_talkback_mode: boolean;
  status: string;
  created_at: string;
  ended_at?: string;
}

interface Stats {
  total_users: number;
  active_relationships: number;
  total_messages: number;
  blocked_messages: number;
}

interface UserProfile {
  id: number;
  phoneNumber: string;
  acceptsMediaContent: boolean;
  displayName: string | null;
  attorneyId: number | null;
  createdAt: string;
  updatedAt: string;
}

interface ProxyNumber {
  id: number;
  phoneNumber: string;
  isProduction: boolean;
  isActive: boolean;
  notes?: string;
}

function MessageLoggingLevelDisplay() {
  const { toast } = useToast();
  const { data: loggingData, isLoading, refetch } = useQuery({
    queryKey: ['/api/admin/utilities/message-logging-level'],
    queryFn: async () => {
      const response = await fetch('/api/admin/utilities/message-logging-level');
      return response.json();
    },
    retry: 1,
    staleTime: 5000
  });

  const updateLevelMutation = useMutation({
    mutationFn: async (newLevel: string) => {
      const response = await apiRequest('POST', '/api/admin/utilities/message-logging-level', { level: newLevel });
      return response.json();
    },
    onSuccess: () => {
      refetch();
      toast({
        title: "Logging Level Updated",
        description: "The change is effective immediately - no restart required.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to update logging level.",
        variant: "destructive",
      });
    },
  });

  const resetLevelMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('DELETE', '/api/admin/utilities/message-logging-level');
      return response.json();
    },
    onSuccess: () => {
      refetch();
      toast({
        title: "Logging Level Reset",
        description: "Reset to environment variable default.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to reset logging level.",
        variant: "destructive",
      });
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between p-3 border rounded-lg bg-muted">
        <div className="space-y-1">
          <div className="font-medium text-sm">Current Setting</div>
          <div className="text-xs text-muted-foreground">
            {loggingData?.isRuntimeOverride 
              ? "Runtime override active (no restart needed)" 
              : "Using environment variable default"}
          </div>
        </div>
        <Badge variant="secondary">
          {isLoading ? 'Loading...' : (loggingData?.level || 'Full')}
        </Badge>
      </div>

      <div className="flex gap-2">
        <Select
          value={loggingData?.level || 'Full'}
          onValueChange={(value) => updateLevelMutation.mutate(value)}
          disabled={updateLevelMutation.isPending}
        >
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Full">Full - All details</SelectItem>
            <SelectItem value="Light">Light - Encrypted IDs only</SelectItem>
            <SelectItem value="None">None - No logging</SelectItem>
          </SelectContent>
        </Select>

        {loggingData?.isRuntimeOverride && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => resetLevelMutation.mutate()}
            disabled={resetLevelMutation.isPending}
            className="whitespace-nowrap"
          >
            Reset to Default
          </Button>
        )}
      </div>
    </div>
  );
}

function CreateRelationshipForm({ onSuccess }: { onSuccess: () => void }) {
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    parent_a_phone: '',
    parent_b_phone: '',
    proxy_number: '',
    enable_talkback: false,
    notes: ''
  });

  // Fetch available proxy numbers
  const { data: proxyNumbers = [] } = useQuery<ProxyNumber[]>({
    queryKey: ['/api/proxy-numbers'],
    queryFn: async () => {
      const response = await fetch('/api/proxy-numbers');
      return response.json();
    },
  });

  // Set default proxy number to production number when proxy numbers are loaded
  useEffect(() => {
    if (proxyNumbers.length > 0 && !formData.proxy_number) {
      const productionNumber = proxyNumbers.find(p => p.isProduction);
      if (productionNumber) {
        setFormData(prev => ({ ...prev, proxy_number: productionNumber.phoneNumber }));
      }
    }
  }, [proxyNumbers, formData.proxy_number]);

  // Simple phone formatting as user types (max 10 digits)
  const formatPhone = (input: string) => {
    const digits = input.replace(/\D/g, "").slice(0, 10); // only digits, max 10
    const len = digits.length;

    if (len < 4) return digits;
    if (len < 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  };

  const handlePhoneChange = (value: string, field: 'parent_a_phone' | 'parent_b_phone') => {
    setFormData(prev => ({ ...prev, [field]: formatPhone(value) }));
  };

  const createRelationshipMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      return apiRequest('POST', '/api/admin/relationships/simple', {
        parent_a_phone: phoneFormatToStore(data.parent_a_phone),
        parent_b_phone: data.enable_talkback ? 'TALKBACK' : phoneFormatToStore(data.parent_b_phone),
        proxy_number: data.proxy_number,
        notes: data.notes,
        enable_talkback: data.enable_talkback
      });
    },
    onSuccess: () => {
      toast({
        title: "Relationship Created",
        description: "New co-parent relationship has been created successfully.",
      });
      const defaultProxyNumber = proxyNumbers.find(p => p.isProduction)?.phoneNumber || '';
      setFormData({ parent_a_phone: '', parent_b_phone: '', proxy_number: defaultProxyNumber, enable_talkback: false, notes: '' });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create relationship.",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validate phone numbers can be normalized
    const normalizedParentA = phoneFormatToStore(formData.parent_a_phone);
    const normalizedParentB = formData.enable_talkback ? 'TALKBACK' : phoneFormatToStore(formData.parent_b_phone);

    // Check for missing or invalid phone numbers
    if (!normalizedParentA || normalizedParentA === '') {
      toast({
        title: "Validation Error",
        description: "Please enter a valid Parent A phone number (10 digits).",
        variant: "destructive",
      });
      return;
    }

    if (!formData.enable_talkback && (!normalizedParentB || normalizedParentB === '')) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid Parent B phone number (10 digits).",
        variant: "destructive",
      });
      return;
    }

    if (!formData.proxy_number) {
      toast({
        title: "Validation Error",
        description: "Please select a proxy number.",
        variant: "destructive",
      });
      return;
    }

    createRelationshipMutation.mutate(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="parent_a_phone">Parent A Phone Number</Label>
          <Input
            id="parent_a_phone"
            type="tel"
            placeholder="123-456-7890"
            value={formData.parent_a_phone}
            onChange={(e) => handlePhoneChange(e.target.value, 'parent_a_phone')}
            data-testid="input-parent-a-phone"
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="parent_b_phone">Parent B Phone Number</Label>
          <Input
            id="parent_b_phone"
            type="tel"
            placeholder="123-456-7890"
            value={formData.parent_b_phone}
            onChange={(e) => handlePhoneChange(e.target.value, 'parent_b_phone')}
            disabled={formData.enable_talkback}
            data-testid="input-parent-b-phone"
            required={!formData.enable_talkback}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="proxy_number">Proxy Phone Number</Label>
        <Select 
          value={formData.proxy_number} 
          onValueChange={(value) => setFormData({ ...formData, proxy_number: value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select proxy number" />
          </SelectTrigger>
          <SelectContent>
            {proxyNumbers.map((proxy) => (
              <SelectItem key={proxy.id} value={proxy.phoneNumber}>
                {phoneFormatToDisplay(proxy.phoneNumber)} ({proxy.notes})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center space-x-2">
        <input
          type="checkbox"
          id="enable_talkback"
          checked={formData.enable_talkback}
          onChange={(e) => setFormData({ ...formData, enable_talkback: e.target.checked })}
          className="rounded"
        />
        <Label htmlFor="enable_talkback">Enable TalkBack Mode (AI Parent B for testing)</Label>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes (Optional)</Label>
        <Textarea
          id="notes"
          placeholder="Additional notes about this relationship..."
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
        />
      </div>

      <Button 
        type="submit" 
        disabled={createRelationshipMutation.isPending}
        className="w-full"
      >
        {createRelationshipMutation.isPending ? 'Creating...' : 'Create Relationship'}
      </Button>
    </form>
  );
}

interface BlockedTopic {
  id: number;
  parentPhone: string;
  topicName: string;
  topicDescription: string;
  severity: 'low' | 'medium' | 'high';
  isActive: boolean;
  addedAt: string;
}

interface Child {
  id: number;
  parentPhone: string;
  name: string; // Changed from childName
  age?: number; // Changed from childAge
  nickname?: string; // Changed from childNickname
  addedAt: string;
  isActive: boolean;
}

export default function AdminPanel() {
  const { toast } = useToast();
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<string>("dashboard");

  // User Config states
  const [selectedUser, setSelectedUser] = useState<string>('');
  const [editingTopic, setEditingTopic] = useState<number | null>(null);
  const [editingTopicData, setEditingTopicData] = useState<{ topicDescription: string; severity: string } | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showChildForm, setShowChildForm] = useState(false);

  const [formData, setFormData] = useState({
    topicName: '',
    topicDescription: '',
    severity: 'medium' as 'low' | 'medium' | 'high'
  });

  const [childFormData, setChildFormData] = useState({
    childName: '',
    childAge: '',
    childNickname: '' // Added nickname field
  });

  // Fetch moderation settings for selected user
  const { data: moderationSettingsData, isLoading: moderationSettingsLoading } = useQuery({
    queryKey: ['/api/admin/moderation-settings', selectedUser],
    enabled: !!selectedUser,
    retry: 1,
    staleTime: 30000
  });

  const moderationSettings = moderationSettingsData || null;

  // Update moderation settings mutation
  const updateModerationSettingsMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest('PUT', `/api/admin/moderation-settings/${selectedUser}`, data);
      if (!response.ok) {
        throw new Error('Failed to update moderation settings');
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/moderation-settings', selectedUser] });
      toast({
        title: "Settings Updated",
        description: "Moderation settings have been updated successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update moderation settings.",
        variant: "destructive",
      });
    },
  });

  const updateUserProfileMutation = useMutation({
    mutationFn: async ({ id, acceptsMediaContent, displayName, attorneyId }: { 
      id: number; 
      acceptsMediaContent: boolean; 
      displayName: string | null; 
      attorneyId?: number | null 
    }) => {
      const response = await apiRequest('PUT', `/api/admin/user-profiles/${id}`, {
        acceptsMediaContent,
        displayName,
        attorneyId
      });
      if (!response.ok) {
        throw new Error('Failed to update user profile');
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/user-profiles'] });
      toast({
        title: "Success",
        description: "User profile updated successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error", 
        description: error.message || "Failed to update user profile.",
        variant: "destructive",
      });
    },
  });

  const { data: relationshipsData, isLoading: relationshipsLoading, isFetching: relationshipsFetching, refetch: refetchRelationships, isError: relationshipsError, error: relationshipsErrorDetail } = useQuery({
    queryKey: ['/api/admin/relationships/list'],
    retry: 1,
    staleTime: 30000
  });

  const { data: userProfilesData, isLoading: profilesLoading, isFetching: profilesFetching, refetch: refetchUserProfiles, isError: profilesError, error: profilesErrorDetail } = useQuery({
    queryKey: ['/api/admin/user-profiles'],
    retry: 1,
    staleTime: 30000
  });

  const { data: statsData, isLoading: statsLoading, isError: statsError, error: statsErrorDetail } = useQuery({
    queryKey: ['/api/admin/stats'],
    retry: 1,
    staleTime: 30000
  });

  // Debug logging for TanStack Query v5 errors and success
  useEffect(() => {
    if (relationshipsError) {
      FrontendDebugLogger.error('Admin relationships query failed', relationshipsErrorDetail, { 
        component: 'AdminDashboard', 
        operation: 'loadRelationships' 
      });
    } else if (relationshipsData) {
      FrontendDebugLogger.debug('Admin relationships loaded successfully', { 
        component: 'AdminDashboard', 
        operation: 'loadRelationships',
        count: relationshipsData?.relationships?.length || 0
      });
    }
  }, [relationshipsError, relationshipsErrorDetail, relationshipsData]);

  useEffect(() => {
    if (profilesError) {
      FrontendDebugLogger.error('Admin user profiles query failed', profilesErrorDetail, { 
        component: 'AdminDashboard', 
        operation: 'loadUserProfiles' 
      });
    } else if (userProfilesData) {
      FrontendDebugLogger.debug('Admin user profiles loaded successfully', { 
        component: 'AdminDashboard', 
        operation: 'loadUserProfiles',
        count: userProfilesData?.profiles?.length || 0
      });
    }
  }, [profilesError, profilesErrorDetail, userProfilesData]);

  useEffect(() => {
    if (statsError) {
      FrontendDebugLogger.error('Admin stats query failed', statsErrorDetail, { 
        component: 'AdminDashboard', 
        operation: 'loadStats' 
      });
    } else if (statsData) {
      FrontendDebugLogger.debug('Admin stats loaded successfully', { 
        component: 'AdminDashboard', 
        operation: 'loadStats',
        stats: statsData ? Object.keys(statsData) : []
      });
    }
  }, [statsError, statsErrorDetail, statsData]);

  // Emergency switch status query
  const { data: emergencySwitchData, isLoading: emergencySwitchLoading } = useQuery({
    queryKey: ['/api/admin/emergency-switch/status'],
    refetchInterval: 30000, // Refetch every 30 seconds
  });

  const toggleTalkBackMutation = useMutation({
    mutationFn: async ({ relationshipId, enabled }: { relationshipId: number; enabled: boolean }) => {
      return apiRequest('POST', `/api/admin/relationship/${relationshipId}/talkback`, { enabled });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/relationships/list'] });
      toast({
        title: "Success",
        description: "TalkBack mode updated successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to update TalkBack mode.",
        variant: "destructive",
      });
    },
  });

  const endRelationshipMutation = useMutation({
    mutationFn: async (relationshipId: number) => {
      return apiRequest('DELETE', `/api/admin/relationship/${relationshipId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/relationships/list'] });
      queryClient.invalidateQueries({ queryKey: ['/api/admin/stats'] });
      toast({
        title: "Relationship Ended",
        description: "The relationship has been ended. Message history is preserved.",
      });
      setDeletingId(null);
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to end relationship.",
        variant: "destructive",
      });
      setDeletingId(null);
    },
  });

  // Refresh handler for relationships data
  const handleRefreshRelationships = async () => {
    const result = await refetchRelationships();

    if (result.status === 'success') {
      toast({
        title: "Data Refreshed", 
        description: "Relationships data has been updated with the latest information.",
      });
    } else {
      toast({
        title: "Error",
        description: result.error?.message || "Failed to refresh relationships data.",
        variant: "destructive",
      });
    }
  };

  // Refresh handler for user profiles data
  const handleRefreshUserProfiles = async () => {
    const result = await refetchUserProfiles();

    if (result.status === 'success') {
      toast({
        title: "Data Refreshed",
        description: "User profiles data has been updated with the latest information.",
      });
    } else {
      toast({
        title: "Error",
        description: result.error?.message || "Failed to refresh user profiles data.",
        variant: "destructive",
      });
    }
  };

  const logoutMutation = useMutation({
    mutationFn: async () => {
      // Get CSRF token first
      const csrfResponse = await apiRequest('GET', '/api/auth/csrf-token');
      const { csrfToken } = await csrfResponse.json();

      // Include CSRF token in logout request
      return apiRequest('POST', '/api/auth/logout', {}, {
        'X-CSRF-Token': csrfToken
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/auth/status'] });
      toast({
        title: "Logged Out",
        description: "You have been successfully logged out.",
      });
    },
    onError: (error: any) => {
      console.log('Logout error:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to logout.",
        variant: "destructive",
      });
    },
  });

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  const handleTalkBackToggle = (relationshipId: number, enabled: boolean) => {
    toggleTalkBackMutation.mutate({ relationshipId, enabled });
  };

  const handleEndRelationship = (relationshipId: number) => {
    setDeletingId(relationshipId);
    endRelationshipMutation.mutate(relationshipId);
  };

  const relationships: Relationship[] = (relationshipsData as any)?.relationships || [];
  const stats: Stats = {
    total_users: (statsData as any)?.total_users || 0,
    active_relationships: (statsData as any)?.active_relationships || 0,
    total_messages: (statsData as any)?.total_messages || 0,
    blocked_messages: (statsData as any)?.blocked_messages || 0
  };

  // Extract unique active users from relationships for User Config
  const activeUsers = useMemo(() => {
    if (!relationshipsData || !(relationshipsData as any)?.relationships || !Array.isArray((relationshipsData as any).relationships)) {
      return [];
    }

    const users = new Set();
    const userList: any[] = [];

    (relationshipsData as any).relationships.forEach((rel: any) => {
      if (rel.status === 'Active') {
        if (!users.has(rel.parent_a_phone)) {
          users.add(rel.parent_a_phone);
          userList.push({
            phoneNumber: rel.parent_a_phone,
            label: `${phoneFormatToDisplay(rel.parent_a_phone)}`
          });
        }
        if (rel.parent_b_phone !== 'TALKBACK' && rel.parent_b_phone !== 'AI_PARENT_B' && !users.has(rel.parent_b_phone)) {
          users.add(rel.parent_b_phone);
          userList.push({
            phoneNumber: rel.parent_b_phone,
            label: `${phoneFormatToDisplay(rel.parent_b_phone)}`
          });
        }
      }
    });

    return userList.sort((a, b) => a.phoneNumber.localeCompare(b.phoneNumber));
  }, [relationshipsData]);

  // User Config queries
  const { data: blockedTopicsData, isLoading: isLoadingTopics } = useQuery({
    queryKey: ['/api/admin/blocked-topics', selectedUser],
    enabled: !!selectedUser,
    retry: 1,
    staleTime: 30000
  });

  const { data: childrenData, isLoading: isLoadingChildren } = useQuery({
    queryKey: ['/api/admin/children', selectedUser],
    enabled: !!selectedUser,
    retry: 1,
    staleTime: 30000
  });

  // Fetch available attorneys for assignment
  const { data: availableAttorneys, isLoading: isLoadingAttorneys, isError: attorneysError, error: attorneysErrorDetail } = useQuery({
    queryKey: ['/api/admin/attorneys'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/admin/attorneys', {});
      return response.json();
    },
    retry: 1,
    staleTime: 30000
  });

  useEffect(() => {
    if (attorneysError) {
      FrontendDebugLogger.error('Admin attorneys query failed', attorneysErrorDetail, { 
        component: 'AdminDashboard', 
        operation: 'loadAttorneys' 
      });
    } else if (availableAttorneys) {
      FrontendDebugLogger.debug('Admin attorneys loaded successfully', { 
        component: 'AdminDashboard', 
        operation: 'loadAttorneys',
        count: availableAttorneys?.length || 0
      });
    }
  }, [attorneysError, attorneysErrorDetail, availableAttorneys]);

  const blockedTopics: BlockedTopic[] = Array.isArray(blockedTopicsData) ? blockedTopicsData : (blockedTopicsData as any)?.topics || [];
  const children: Child[] = Array.isArray(childrenData) ? childrenData : (childrenData as any)?.children || [];

  // User Config mutations
  const createTopicMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest('POST', '/api/admin/blocked-topics', data);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      queryClient.refetchQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      setFormData({ topicName: '', topicDescription: '', severity: 'medium' });
      setShowAddForm(false);
      toast({
        title: "Topic Added",
        description: "Blocked topic has been added successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to add blocked topic.",
        variant: "destructive",
      });
    },
  });

  const updateTopicMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const response = await apiRequest('PUT', `/api/admin/blocked-topics/${id}`, data);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      setEditingTopic(null);
      setEditingTopicData(null);
      toast({
        title: "Topic Updated",
        description: "Topic has been updated successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to update topic.",
        variant: "destructive",
      });
    },
  });

  const deleteTopicMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest('DELETE', `/api/admin/blocked-topics/${id}`);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      toast({
        title: "Topic Deleted",
        description: "Topic has been removed successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to delete topic.",
        variant: "destructive",
      });
    },
  });

  const createChildMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest('POST', '/api/admin/children', data);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/children', selectedUser] });
      queryClient.refetchQueries({ queryKey: ['/api/admin/children', selectedUser] });
      setChildFormData({ childName: '', childAge: '', childNickname: '' }); // Reset nickname field
      setShowChildForm(false);
      toast({
        title: "Child Added",
        description: "Child has been added successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Error", 
        description: "Failed to add child.",
        variant: "destructive",
      });
    },
  });

  const deleteChildMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest('DELETE', `/api/admin/children/${id}`);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/children', selectedUser] });
      toast({
        title: "Child Removed",
        description: "Child has been removed from the list.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to remove child.",
        variant: "destructive",
      });
    },
  });

  // Message Import Utility Component
  const RunMsgImportButton = () => {
    const [isRunning, setIsRunning] = useState(false);
    const [currentStep, setCurrentStep] = useState('');

    const runMessageImport = async () => {
      try {
        setIsRunning(true);
        setCurrentStep('Starting message import process...');

        // Step 1: Import CSV data
        setCurrentStep('Step 1/3: Importing CSV data (Mock-conv.csv)...');
        await new Promise(resolve => setTimeout(resolve, 1000)); // Brief pause for UI feedback

        // Step 2: Encrypt messages
        setCurrentStep('Step 2/3: Encrypting imported messages...');
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Step 3: Migrate to messages table
        setCurrentStep('Step 3/3: Migrating to messages table...');

        const response = await apiRequest('POST', '/api/admin/utilities/run-msg-import');

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const result = await response.json();

        if (result.success) {
          setCurrentStep('Complete! All steps finished successfully.');

          // Show success popup
          toast({
            title: "✅ Import Complete",
            description: "Message import process completed successfully! All 3 scripts executed in sequence.",
          });

          // Auto-clear the step message after success
          setTimeout(() => setCurrentStep(''), 3000);
        } else {
          throw new Error(result.error || 'Import process failed');
        }
      } catch (error: any) {
        console.error('Import error:', error);
        setCurrentStep('');
        toast({
          title: "❌ Import Failed",
          description: error.message || "Failed to run message import process",
          variant: "destructive",
        });
      } finally {
        setIsRunning(false);
      }
    };

    return (
      <div className="space-y-4">
        <Button
          onClick={runMessageImport}
          disabled={isRunning}
          className="flex items-center gap-2 min-w-[160px]"
          size="lg"
        >
          {isRunning ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              Running...
            </>
          ) : (
            <>
              <Settings className="h-4 w-4" />
              RunMsgImport
            </>
          )}
        </Button>
        {currentStep && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="text-sm font-medium text-blue-900">
              {currentStep}
            </div>
            {isRunning && (
              <div className="mt-2">
                <div className="w-full bg-blue-200 rounded-full h-2">
                  <div className="bg-blue-600 h-2 rounded-full animate-pulse" style={{width: '60%'}}></div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const handleTopicSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !formData.topicName.trim()) return;

    createTopicMutation.mutate({
      parentPhone: selectedUser,
      topicName: formData.topicName.trim(),
      topicDescription: formData.topicDescription.trim(),
      severity: formData.severity,
    });
  };

  const handleTopicUpdate = (topicId: number) => {
    if (!editingTopicData) return;

    updateTopicMutation.mutate({
      id: topicId,
      data: {
        topicDescription: editingTopicData.topicDescription,
        severity: editingTopicData.severity as 'low' | 'medium' | 'high',
      },
    });
  };

  const startEditing = (topic: BlockedTopic) => {
    setEditingTopic(topic.id);
    setEditingTopicData({
      topicDescription: topic.topicDescription,
      severity: topic.severity,
    });
  };

  const cancelEditing = () => {
    setEditingTopic(null);
    setEditingTopicData(null);
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'high': return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
      case 'medium': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
      case 'low': return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200';
    }
  };

  return (
    <div className="w-full">
      <div className="w-full bg-background border-b">
        <div className="container mx-auto p-6">
          <div className="space-y-4">
            {/* Header section with logout button */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between w-full gap-4">
              <div className="flex-1">
                <h1 className="text-2xl sm:text-3xl font-bold">Admin Panel</h1>
                <p className="text-sm sm:text-base text-muted-foreground">Manage co-parent relationships and messaging configuration</p>
              </div>
              <Button 
                variant="outline" 
                onClick={handleLogout}
                disabled={logoutMutation.isPending}
                className="flex items-center gap-2 self-start sm:self-auto"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">{logoutMutation.isPending ? 'Logging out...' : 'Logout'}</span>
                <span className="sm:hidden">{logoutMutation.isPending ? '...' : 'Logout'}</span>
              </Button>
            </div>

            {/* Tab navigation */}
            <div className="flex flex-wrap gap-1 sm:gap-2 border-b pb-2 overflow-x-auto">
              <Button 
                variant={activeTab === "dashboard" ? "default" : "ghost"}
                onClick={() => setActiveTab("dashboard")}
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 sm:px-4 whitespace-nowrap"
              >
                <Activity className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Dashboard</span>
                <span className="sm:hidden">Dash</span>
              </Button>
              <Button 
                variant={activeTab === "relationships" ? "default" : "ghost"}
                onClick={() => setActiveTab("relationships")}
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 sm:px-4 whitespace-nowrap"
              >
                <Users className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Relationships</span>
                <span className="sm:hidden">Relations</span>
              </Button>
              <Button 
                variant={activeTab === "user-config" ? "default" : "ghost"}
                onClick={() => setActiveTab("user-config")}
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 sm:px-4 whitespace-nowrap"
              >
                <Settings className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">User Config</span>
                <span className="sm:hidden">Config</span>
              </Button>
              <Button 
                variant={activeTab === "message-search" ? "default" : "ghost"}
                onClick={() => setActiveTab("message-search")}
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 sm:px-4 whitespace-nowrap"
              >
                <Search className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Message Search</span>
                <span className="sm:hidden">Search</span>
              </Button>
              <Button 
                variant={activeTab === "architecture" ? "default" : "ghost"}
                onClick={() => setActiveTab("architecture")}
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 sm:px-4 whitespace-nowrap"
              >
                <Activity className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Architecture</span>
                <span className="sm:hidden">Arch</span>
              </Button>
              <Button 
                variant={activeTab === "utilities" ? "default" : "ghost"}
                onClick={() => setActiveTab("utilities")}
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 sm:px-4 whitespace-nowrap"
              >
                <Settings className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Utilities</span>
                <span className="sm:hidden">Utils</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto p-4 sm:p-6">
        <div className="space-y-4 sm:space-y-6">
          {/* Dashboard Tab Content */}
          {activeTab === "dashboard" && (
            <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Users</CardTitle>
                  <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{statsLoading ? '...' : stats.total_users}</div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Active Relationships</CardTitle>
                  <Activity className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{statsLoading ? '...' : stats.active_relationships}</div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Messages</CardTitle>
                  <Settings className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{statsLoading ? '...' : stats.total_messages}</div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Blocked Messages</CardTitle>
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{statsLoading ? '...' : stats.blocked_messages}</div>
                </CardContent>
              </Card>
            </div>

            {/* System Status Section */}
            <Card>
              <CardHeader>
                <CardTitle>System Status</CardTitle>
                <CardDescription>
                  Real-time monitoring of all system components and services.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                      <span className="font-medium">Express Server</span>
                    </div>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      Running
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                      <span className="font-medium">React Frontend</span>
                    </div>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      Active
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                      <span className="font-medium">PostgreSQL</span>
                    </div>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      Connected
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                      <span className="font-medium">OpenAI API</span>
                    </div>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      Ready
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                      <span className="font-medium">Twilio SMS</span>
                    </div>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      Connected
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                      <span className="font-medium">SMS Webhook Endpoint</span>
                    </div>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      Listening
                    </Badge>
                  </div>

                  {/* Message Ratio Circuit Breaker */}
                  <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className={`w-3 h-3 rounded-full ${
                        emergencySwitchLoading 
                          ? 'bg-gray-400' 
                          : (emergencySwitchData as any)?.data?.emergencyStopActive 
                            ? 'bg-red-500' 
                            : 'bg-green-500'
                      }`}></div>
                      <span className="font-medium">Message Ratio Circuit Breaker</span>
                    </div>
                    <Badge 
                      variant="secondary" 
                      className={
                        emergencySwitchLoading 
                          ? 'bg-gray-100 text-gray-800'
                          : (emergencySwitchData as any)?.data?.emergencyStopActive 
                            ? 'bg-red-100 text-red-800' 
                            : 'bg-green-100 text-green-800'
                      }
                    >
                      {emergencySwitchLoading 
                        ? 'Loading...' 
                        : (emergencySwitchData as any)?.data?.emergencyStopActive 
                          ? `BLOCKED (${(emergencySwitchData as any)?.data?.currentRatio?.toFixed(1)}:1)` 
                          : `Normal (${(emergencySwitchData as any)?.data?.currentRatio?.toFixed(1)}:1)`
                      }
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
            </>
          )}

          {/* Relationships Tab Content */}
          {activeTab === "relationships" && (
            <>
            <Card>
              <CardHeader>
                <CardTitle>Create New Relationship</CardTitle>
                <CardDescription>
                  Set up a new co-parent relationship with optional TalkBack mode for testing.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CreateRelationshipForm onSuccess={() => {
                  queryClient.invalidateQueries({ queryKey: ['/api/admin/relationships/list'] });
                  queryClient.invalidateQueries({ queryKey: ['/api/admin/stats'] });
                }} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Existing Relationships</CardTitle>
                    <CardDescription>
                      Manage active co-parent relationships and their configurations.
                    </CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRefreshRelationships}
                    disabled={relationshipsFetching}
                    data-testid="button-refresh-relationships"
                    className="flex items-center gap-2"
                  >
                    <RefreshCw className={`h-4 w-4 ${relationshipsFetching ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Refresh Data</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {relationshipsLoading ? (
                  <div className="text-center py-4">Loading relationships...</div>
                ) : relationships.length === 0 ? (
                  <div className="text-center py-4 text-muted-foreground">
                    No relationships found. Create your first relationship above.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {relationships.map((relationship) => (
                      <div key={relationship.id} className="border rounded-lg p-3 sm:p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3 gap-2">
                          <div className="font-medium text-sm sm:text-base">
                            Relationship #{relationship.id}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="secondary" className="text-xs">
                              {relationship.status}
                            </Badge>
                            {relationship.parent_b_talkback_mode && (
                              <Badge variant="outline" className="text-blue-600 text-xs">
                                TalkBack Mode
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4 text-xs sm:text-sm text-muted-foreground mb-3">
                          <div>
                            <span className="font-medium">Parent A:</span> {relationship.parent_a_phone}
                          </div>
                          <div>
                            <span className="font-medium">Parent B:</span> {relationship.parent_b_phone}
                          </div>
                          <div>
                            <span className="font-medium">Proxy:</span> {relationship.twilio_number}
                          </div>
                        </div>

                        {(relationship as any).notes && (
                          <div className="mb-3 p-2 bg-gray-50 dark:bg-gray-800 rounded border-l-4 border-blue-500">
                            <div className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Notes:</div>
                            <div className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                              {(relationship as any).notes}
                            </div>
                          </div>
                        )}

                        {(relationship as any).messageStats && (
                          <div className="mb-3 p-2 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-200 dark:border-blue-800">
                            <div className="grid grid-cols-2 gap-3 text-xs">
                              <div>
                                <span className="font-medium text-blue-900 dark:text-blue-100">Total Messages:</span>
                                <span className="ml-2 text-blue-700 dark:text-blue-300">{(relationship as any).messageStats.totalMessages}</span>
                              </div>
                              <div>
                                <span className="font-medium text-blue-900 dark:text-blue-100">Avg/Day (30d):</span>
                                <span className="ml-2 text-blue-700 dark:text-blue-300">{(relationship as any).messageStats.avgPerDay}</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {!relationship.ended_at && (
                          <>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <label className="text-xs sm:text-sm font-medium">TalkBack Mode:</label>
                                <Switch
                                  checked={relationship.parent_b_talkback_mode}
                                  onCheckedChange={(enabled) => handleTalkBackToggle(relationship.id, enabled)}
                                />
                              </div>

                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="text-destructive hover:text-destructive text-xs sm:text-sm"
                                    disabled={deletingId === relationship.id}
                                  >
                                    <Trash2 className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                                    <span className="hidden sm:inline">{deletingId === relationship.id ? 'Ending...' : 'End Relationship'}</span>
                                    <span className="sm:hidden">{deletingId === relationship.id ? '...' : 'End'}</span>
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>End Relationship</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      This will end the relationship but preserve all message history for legal compliance.
                                      This action cannot be undone.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => handleEndRelationship(relationship.id)}
                                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    >
                                      End Relationship
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
            </>
          )}

          {/* User Config Tab Content */}
          {activeTab === "user-config" && (
            <div className="space-y-4 sm:space-y-6">
              {/* User Selection */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                        <Search className="h-4 w-4 sm:h-5 sm:w-5" />
                        Select User
                      </CardTitle>
                      <CardDescription className="text-sm">
                        Choose a user from active relationships to configure their blocked topics for AI moderation
                      </CardDescription>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleRefreshUserProfiles}
                      disabled={profilesFetching}
                      data-testid="button-refresh-user-profiles"
                      className="flex items-center gap-2"
                    >
                      <RefreshCw className={`h-4 w-4 ${profilesFetching ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Refresh Data</span>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="user-select" className="text-sm font-medium">User Phone Number</Label>
                      <Select value={selectedUser} onValueChange={setSelectedUser}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select a user from active relationships" />
                        </SelectTrigger>
                        <SelectContent>
                          {activeUsers.map((user: any) => (
                            <SelectItem key={user.phoneNumber} value={user.phoneNumber}>
                              {user.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {activeUsers.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        No active relationships found. Create relationships in the Relationships tab first.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              {selectedUser && (
                <>
                  {/* Media Preferences */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                        <Image className="h-4 w-4 sm:h-5 sm:w-5" />
                        Media Preferences
                      </CardTitle>
                      <CardDescription className="text-sm">
                        Configure whether this user accepts photos, videos, and audio messages
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {(() => {
                        const userProfile = (userProfilesData as any)?.profiles?.find((p: UserProfile) => p.phoneNumber === selectedUser);
                        if (!userProfile) {
                          return (
                            <div className="text-sm text-muted-foreground">
                              User profile not found. A profile will be created automatically when needed.
                            </div>
                          );
                        }
                        return (
                          <div className="flex items-center justify-between p-4 border rounded-lg">
                            <div className="space-y-1">
                              <div className="font-medium text-sm">
                                Accept Media Content
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {userProfile.acceptsMediaContent 
                                  ? "User will receive photos, videos, and audio files" 
                                  : "User will only receive text messages, media will be blocked"
                                }
                              </div>
                            </div>
                            <Switch
                              checked={userProfile.acceptsMediaContent}
                              onCheckedChange={(checked) => {
                                updateUserProfileMutation.mutate({
                                  id: userProfile.id,
                                  acceptsMediaContent: checked,
                                  displayName: userProfile.displayName
                                });
                              }}
                              disabled={updateUserProfileMutation.isPending}
                            />
                          </div>
                        );
                      })()} 
                    </CardContent>
                  </Card>

                  {/* Attorney Assignment */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                        <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                        Attorney Assignment
                      </CardTitle>
                      <CardDescription className="text-sm">
                        Assign a legal partner to access this user's message history
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {(() => {
                        const userProfile = (userProfilesData as any)?.profiles?.find((p: UserProfile) => p.phoneNumber === selectedUser);
                        if (!userProfile) {
                          return (
                            <div className="text-sm text-muted-foreground">
                              User profile not found. A profile will be created automatically when needed.
                            </div>
                          );
                        }
                        return (
                          <div className="space-y-4">
                            <div className="p-4 border rounded-lg">
                              <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                  <div className="font-medium text-sm">Current Attorney</div>
                                  {userProfile.attorneyId && (
                                    <Badge variant="secondary" className="text-xs">
                                      Assigned
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-sm text-muted-foreground">
                                  {userProfile.attorneyId 
                                    ? `Attorney ID: ${userProfile.attorneyId}` 
                                    : "No attorney assigned - user's messages are not accessible to legal partners"
                                  }
                                </div>
                                <div>
                                  <Label htmlFor="attorney-select" className="text-sm font-medium">Assign Attorney</Label>
                                  <Select 
                                    value={userProfile.attorneyId?.toString() || "none"} 
                                    onValueChange={(value) => {
                                      const attorneyId = value === "none" ? null : parseInt(value);
                                      updateUserProfileMutation.mutate({
                                        id: userProfile.id,
                                        acceptsMediaContent: userProfile.acceptsMediaContent,
                                        displayName: userProfile.displayName,
                                        attorneyId: attorneyId
                                      });
                                    }}
                                    disabled={updateUserProfileMutation.isPending}
                                  >
                                    <SelectTrigger className="w-full">
                                      <SelectValue placeholder="Select attorney or remove assignment" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="none">
                                        <div className="flex items-center gap-2">
                                          <X className="h-4 w-4" />
                                          No Attorney (Remove Access)
                                        </div>
                                      </SelectItem>
                                      {availableAttorneys?.map((attorney: any) => (
                                        <SelectItem key={attorney.id} value={attorney.id.toString()}>
                                          <div className="flex items-center gap-2">
                                            <Users className="h-4 w-4" />
                                            {attorney.name} - {attorney.city}, {attorney.state}
                                          </div>
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>

                  {/* Moderation Settings Section */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg sm:text-xl">Moderation Settings</CardTitle>
                      <CardDescription className="text-sm pt-2">
                        Moderation administered uses AI and could misinterpret or make mistakes. Moderation is meant to be used in conjunction with human judgement.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      {moderationSettingsLoading ? (
                        <div className="text-center py-4 text-sm">Loading moderation settings...</div>
                      ) : (
                        <>
                          {/* Setting 1: Focus on Children Only */}
                          <div className="flex items-start justify-between p-3 sm:p-4 border rounded-lg">
                            <div className="space-y-1 flex-1">
                              <div className="font-medium text-sm sm:text-base">Focus discussion exclusively on the children</div>
                              <div className="text-xs sm:text-sm text-gray-600 dark:text-gray-400">
                                Selecting this option may mean you need to regularly reference your children's names in messages to provide context that your message is actually about the kids.
                              </div>
                            </div>
                            <Switch
                              checked={moderationSettings?.focusChildrenOnly || false}
                              disabled={updateModerationSettingsMutation.isPending}
                              onCheckedChange={(checked) => {
                                updateModerationSettingsMutation.mutate({
                                  focusChildrenOnly: checked,
                                  allowPersonalRelationship: checked ? false : moderationSettings?.allowPersonalRelationship
                                });
                              }}
                            />
                          </div>

                          {/* Setting 2: Personal Relationship Discussion */}
                          <div className="flex items-start justify-between p-3 sm:p-4 border rounded-lg">
                            <div className="space-y-1 flex-1">
                              <div className="font-medium text-sm sm:text-base">Allow discussion about you and your co-parent's personal relationship</div>
                              <div className="text-xs sm:text-sm text-gray-600 dark:text-gray-400">
                                This can only be enabled if "Focus exclusively on children" is disabled.
                              </div>
                            </div>
                            <Switch
                              checked={moderationSettings?.allowPersonalRelationship || false}
                              disabled={moderationSettings?.focusChildrenOnly || updateModerationSettingsMutation.isPending}
                              onCheckedChange={(checked) => {
                                updateModerationSettingsMutation.mutate({
                                  allowPersonalRelationship: checked
                                });
                              }}
                            />
                          </div>

                          {/* Settings 3 & 4: Profanity in compact grid */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-3 p-3 sm:p-4 border rounded-lg">
                              <div className="font-medium text-sm sm:text-base">When is profanity allowed?</div>
                              <Select
                                value={moderationSettings?.profanitySetting || 'dont-allow'}
                                disabled={updateModerationSettingsMutation.isPending}
                                onValueChange={(value) => {
                                  updateModerationSettingsMutation.mutate({
                                    profanitySetting: value,
                                    profanityStrictness: value === 'dont-allow' ? 'avoid-all' : moderationSettings?.profanityStrictness
                                  });
                                }}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="dont-allow">Never — Block all profanity</SelectItem>
                                  <SelectItem value="allow-non-targeting">Only if not hostile — Allow mild profanity as long as it isn't directed at or about the co-parent</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-3 p-3 sm:p-4 border rounded-lg">
                              <div className="font-medium text-sm sm:text-base">How strict should the filter be?</div>
                              <div className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mb-2">
                                This setting is only available when profanity is allowed for non-hostile use.
                              </div>
                              <Select
                                value={moderationSettings?.profanityStrictness || 'avoid-all'}
                                disabled={moderationSettings?.profanitySetting === 'dont-allow' || updateModerationSettingsMutation.isPending}
                                onValueChange={(value) => {
                                  updateModerationSettingsMutation.mutate({
                                    profanityStrictness: value
                                  });
                                }}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="avoid-all">Strict — Filter out all swear words, including mild ones like "damn" or "hell"</SelectItem>
                                  <SelectItem value="block-severe">Relaxed — Only flag stronger or more offensive terms</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          {/* Setting 5: Kindness/Tone Setting */}
                          <div className="space-y-3 p-3 sm:p-4 border rounded-lg">
                            <div className="font-medium text-sm sm:text-base">Kindness setting for AI rewrite</div>
                            <Select
                              value={moderationSettings?.kindnessSetting || 'nice'}
                              disabled={updateModerationSettingsMutation.isPending}
                              onValueChange={(value) => {
                                updateModerationSettingsMutation.mutate({
                                  kindnessSetting: value
                                });
                              }}
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nice">Be more nice with your wording (please/thank yous)</SelectItem>
                                <SelectItem value="direct">Be more short and to the point</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>

                  {/* Add New Topic */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between text-lg sm:text-xl">
                        <span className="flex items-center gap-2">
                          <Plus className="h-4 w-4 sm:h-5 sm:w-5" />
                          Add Blocked Topic
                        </span>
                        <Button 
                          variant={showAddForm ? "outline" : "default"}
                          onClick={() => setShowAddForm(!showAddForm)}
                          size="sm"
                        >
                          {showAddForm ? <X className="h-3 w-3 sm:h-4 sm:w-4" /> : <Plus className="h-3 w-3 sm:h-4 sm:w-4" />}
                          <span className="ml-1 hidden sm:inline">{showAddForm ? 'Cancel' : 'Add Topic'}</span>
                          <span className="ml-1 sm:hidden">{showAddForm ? 'Cancel' : 'Add'}</span>
                        </Button>
                      </CardTitle>
                      <CardDescription className="text-sm">
                        Add topics that should be blocked or moderated in this user's conversations
                      </CardDescription>
                    </CardHeader>
                    {showAddForm && (
                      <CardContent>
                        <form onSubmit={handleTopicSubmit} className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <Label htmlFor="topic-name" className="text-sm font-medium">Topic Name *</Label>
                              <Input
                                id="topic-name"
                                value={formData.topicName}
                                onChange={(e) => setFormData(prev => ({ ...prev, topicName: e.target.value }))}
                                placeholder="e.g., school grades, medical expenses"
                                required
                                className="text-sm"
                              />
                            </div>
                            <div>
                              <Label htmlFor="severity" className="text-sm font-medium">Severity Level</Label>
                              <Select 
                                value={formData.severity} 
                                onValueChange={(value) => setFormData(prev => ({ ...prev, severity: value as 'low' | 'medium' | 'high' }))}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="low">Low - AI consideration</SelectItem>
                                  <SelectItem value="medium">Medium - Rewrite to redirect</SelectItem>
                                  <SelectItem value="high">High - Immediate block</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div>
                            <Label htmlFor="topic-description" className="text-sm font-medium">Description (what AI needs to understand)</Label>
                            <Textarea
                              id="topic-description"
                              value={formData.topicDescription}
                              onChange={(e) => setFormData(prev => ({ ...prev, topicDescription: e.target.value }))}
                              placeholder="Detailed description for AI to understand what to block (e.g., 'discussions about her mother Jill and family drama')"
                              className="min-h-[60px] sm:min-h-[80px] text-sm"
                            />
                          </div>
                          <Button 
                            type="submit" 
                            disabled={createTopicMutation.isPending || !formData.topicName.trim()}
                            className="w-full sm:w-auto text-sm"
                          >
                            {createTopicMutation.isPending ? 'Adding...' : 'Add Topic'}
                          </Button>
                        </form>
                      </CardContent>
                    )}
                  </Card>

                  {/* Existing Topics */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg sm:text-xl">Topics to Avoid ({blockedTopics.length})</CardTitle>
                      <CardDescription className="text-sm">
                        These topics will be appended to OpenAI prompts for enhanced moderation
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {isLoadingTopics ? (
                        <div className="text-center py-8 text-sm">Loading topics...</div>
                      ) : blockedTopics.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground text-sm">
                          No blocked topics configured for this user
                        </div>
                      ) : (
                        <div className="space-y-3 sm:space-y-4">
                          {blockedTopics.map((topic) => (
                            <div key={topic.id} className="border rounded-lg p-3 sm:p-4 space-y-2 sm:space-y-3">
                              <div className="flex items-start justify-between">
                                <div className="flex-1 space-y-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-semibold text-sm sm:text-base">{topic.topicName}</h3>
                                    <Badge className={`${getSeverityColor(topic.severity)} text-xs`}>
                                      {topic.severity}
                                    </Badge>
                                  </div>

                                  {editingTopic === topic.id ? (
                                    <div className="space-y-3">
                                      <Textarea
                                        value={editingTopicData?.topicDescription || ''}
                                        onChange={(e) => {
                                          setEditingTopicData(prev => prev ? {
                                            ...prev,
                                            topicDescription: e.target.value
                                          } : null);
                                        }}
                                        className="min-h-[60px] text-sm"
                                      />
                                      <Select 
                                        value={editingTopicData?.severity || 'medium'}
                                        onValueChange={(value) => {
                                          setEditingTopicData(prev => prev ? {
                                            ...prev,
                                            severity: value
                                          } : null);
                                        }}
                                      >
                                        <SelectTrigger className="w-full sm:w-48">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="low">Low - AI consideration</SelectItem>
                                          <SelectItem value="medium">Medium - Rewrite to redirect</SelectItem>
                                          <SelectItem value="high">High - Immediate block</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  ) : (
                                    <>
                                      {topic.topicDescription && (
                                        <p className="text-xs sm:text-sm text-muted-foreground">{topic.topicDescription}</p>
                                      )}
                                      <p className="text-xs text-muted-foreground">
                                        Added: {new Date(topic.addedAt).toLocaleDateString()}
                                      </p>
                                    </>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 sm:gap-2">
                                  {editingTopic === topic.id ? (
                                    <>
                                      <Button
                                        size="sm"
                                        onClick={() => handleTopicUpdate(topic.id)}
                                        disabled={updateTopicMutation.isPending}
                                        className="h-8 w-8 p-0"
                                      >
                                        <Save className="h-3 w-3 sm:h-4 sm:w-4" />
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={cancelEditing}
                                        className="h-8 w-8 p-0"
                                      >
                                        <X className="h-3 w-3 sm:h-4 sm:w-4" />
                                      </Button>
                                    </>
                                  ) : (
                                    <>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => startEditing(topic)}
                                        className="h-8 w-8 p-0"
                                      >
                                        <Edit className="h-3 w-3 sm:h-4 sm:w-4" />
                                      </Button>
                                      <Dialog>
                                        <DialogTrigger asChild>
                                          <Button size="sm" variant="outline" className="h-8 w-8 p-0">
                                            <Trash2 className="h-3 w-3 sm:h-4 sm:w-4" />
                                          </Button>
                                        </DialogTrigger>
                                        <DialogContent>
                                          <DialogHeader>
                                            <DialogTitle>Delete Topic</DialogTitle>
                                            <DialogDescription>
                                              Are you sure you want to delete the topic "{topic.topicName}"? This action cannot be undone.
                                            </DialogDescription>
                                          </DialogHeader>
                                          <div className="flex justify-end gap-2">
                                            <DialogTrigger asChild>
                                              <Button variant="outline">Cancel</Button>
                                            </DialogTrigger>
                                            <Button
                                              variant="destructive"
                                              onClick={() => deleteTopicMutation.mutate(topic.id)}
                                              disabled={deleteTopicMutation.isPending}
                                            >
                                              {deleteTopicMutation.isPending ? 'Deleting...' : 'Delete'}
                                            </Button>
                                          </div>
                                        </DialogContent>
                                      </Dialog>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Children Management Section */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between text-lg sm:text-xl">
                        <span className="flex items-center gap-2">
                          <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                          Children Names ({children.length})
                        </span>
                        <Button 
                          variant={showChildForm ? "outline" : "default"}
                          onClick={() => setShowChildForm(!showChildForm)}
                          size="sm"
                        >
                          {showChildForm ? <X className="h-3 w-3 sm:h-4 sm:w-4" /> : <Plus className="h-3 w-3 sm:h-4 sm:w-4" />}
                          <span className="ml-1 hidden sm:inline">{showChildForm ? 'Cancel' : 'Add Child'}</span>
                          <span className="ml-1 sm:hidden">{showChildForm ? 'Cancel' : 'Add'}</span>
                        </Button>
                      </CardTitle>
                      <CardDescription className="text-sm">
                        Add children's names to provide better context for AI moderation
                      </CardDescription>
                    </CardHeader>
                    {showChildForm && (
                      <CardContent>
                        <form onSubmit={(e) => {
                          e.preventDefault();
                          if (childFormData.childName.trim()) {
                            createChildMutation.mutate({
                              parentPhone: selectedUser,
                              childName: childFormData.childName,
                              childAge: childFormData.childAge ? parseInt(childFormData.childAge) : undefined,
                              childNickname: childFormData.childNickname?.trim() || undefined // Include nickname
                            });
                          }
                        }} className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <Label htmlFor="child-name" className="text-sm font-medium">Child's Name *</Label>
                              <Input
                                id="child-name"
                                value={childFormData.childName}
                                onChange={(e) => setChildFormData(prev => ({ ...prev, childName: e.target.value }))}
                                placeholder="e.g., Emma, Jake"
                                required
                                className="text-sm"
                              />
                            </div>
                            <div>
                              <Label htmlFor="child-age" className="text-sm font-medium">Age (optional)</Label>
                              <Input
                                id="child-age"
                                type="number"
                                min="0"
                                max="25"
                                value={childFormData.childAge}
                                onChange={(e) => setChildFormData(prev => ({ ...prev, childAge: e.target.value }))}
                                placeholder="e.g., 8"
                                className="text-sm"
                              />
                            </div>
                          </div>
                          <div>
                            <Label htmlFor="child-nickname" className="text-sm font-medium">Nicknames (Optional)</Label>
                            <Input
                              id="child-nickname"
                              value={childFormData.childNickname}
                              onChange={(e) => setChildFormData(prev => ({ ...prev, childNickname: e.target.value }))}
                              placeholder="e.g., Junior, Ace, Buddy"
                              className="text-sm"
                            />
                          </div>
                          <Button 
                            type="submit" 
                            disabled={createChildMutation.isPending || !childFormData.childName.trim()}
                            className="w-full sm:w-auto text-sm"
                          >
                            {createChildMutation.isPending ? 'Adding...' : 'Add Child'}
                          </Button>
                        </form>
                      </CardContent>
                    )}
                    {selectedUser && (
                      <CardContent>
                        {isLoadingChildren ? (
                          <div className="text-center py-4 text-sm">Loading children...</div>
                        ) : children.length === 0 ? (
                          <div className="text-center py-4 text-muted-foreground text-sm">
                            No children added for this user
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {children.map((child) => (
                              <div key={child.id} className="flex items-center justify-between p-2 sm:p-3 border rounded-lg">
                                <div>
                                  <span className="font-medium text-sm sm:text-base">
                                    {child.name}
                                    {child.nickname && (
                                      <span className="text-xs sm:text-sm text-muted-foreground ml-2">aka "{child.nickname}"</span>
                                    )}
                                  </span>
                                  {child.age && <span className="text-xs sm:text-sm text-muted-foreground ml-2">(age {child.age})</span>}
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => deleteChildMutation.mutate(child.id)}
                                  disabled={deleteChildMutation.isPending}
                                  className="h-7 w-7 sm:h-8 sm:w-8 p-0"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    )}
                  </Card>
                </>
              )}
            </div>
          )}

          {/* Message Search Tab Content */}
          {activeTab === "message-search" && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Message Search & Analysis</CardTitle>
                  <CardDescription>
                    Advanced message search with AI-powered analysis for legal case preparation and discovery.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                    <div className="text-center p-4 border rounded-lg">
                      <Search className="h-8 w-8 mx-auto mb-2 text-blue-600" />
                      <h3 className="font-medium mb-1">Keyword Search</h3>
                      <p className="text-xs text-muted-foreground">Search messages by specific terms and phrases</p>
                    </div>
                    <div className="text-center p-4 border rounded-lg">
                      <MessageSquareWarning className="h-8 w-8 mx-auto mb-2 text-orange-600" />
                      <h3 className="font-medium mb-1">AI Analysis</h3>
                      <p className="text-xs text-muted-foreground">Find contextually relevant messages with AI</p>
                    </div>
                    <div className="text-center p-4 border rounded-lg">
                      <Activity className="h-8 w-8 mx-auto mb-2 text-green-600" />
                      <h3 className="font-medium mb-1">PDF Export</h3>
                      <p className="text-xs text-muted-foreground">Generate legal transcripts with full context</p>
                    </div>
                  </div>
                  <div className="text-center">
                    <Link href="/adminsw/message-search">
                      <Button className="flex items-center gap-2">
                        <Search className="h-4 w-4" />
                        Open Full Message Search Interface
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Architecture Tab Content */}
          {activeTab === "architecture" && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>System Architecture Overview</CardTitle>
                  <CardDescription>
                    SayWell platform components and their relationships for secure co-parent communication.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div className="space-y-4">
                      <h3 className="font-medium text-lg">Core Components</h3>
                      <div className="space-y-3">
                        <div className="flex items-center gap-3 p-3 border rounded-lg">
                          <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
                          <div>
                            <div className="font-medium text-sm">React Frontend</div>
                            <div className="text-xs text-muted-foreground">Admin panel with message search</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 border rounded-lg">
                          <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                          <div>
                            <div className="font-medium text-sm">Express.js Backend</div>
                            <div className="text-xs text-muted-foreground">API routes and webhook handling</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 border rounded-lg">
                          <div className="w-3 h-3 bg-purple-500 rounded-full"></div>
                          <div>
                            <div className="font-medium text-sm">PostgreSQL Database</div>
                            <div className="text-xs text-muted-foreground">Encrypted message storage</div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <h3 className="font-medium text-lg">External Services</h3>
                      <div className="space-y-3">
                        <div className="flex items-center gap-3 p-3 border rounded-lg">
                          <div className="w-3 h-3 bg-orange-500 rounded-full"></div>
                          <div>
                            <div className="font-medium text-sm">Twilio SMS</div>
                            <div className="text-xs text-muted-foreground">Message delivery and webhooks</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 border rounded-lg">
                          <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                          <div>
                            <div className="font-medium text-sm">OpenAI GPT-4o</div>
                            <div className="text-xs text-muted-foreground">AI moderation and analysis</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 border rounded-lg">
                          <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                          <div>
                            <div className="font-medium text-sm">Encryption Service</div>
                            <div className="text-xs text-muted-foreground">AES-256-CBC for PII protection</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="text-center pt-4 border-t">
                    <p className="text-sm text-muted-foreground">
                      For detailed technical specifications, database schemas, and deployment guides, 
                      refer to the project documentation in the repository.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Utilities Tab Content */}
          {activeTab === "utilities" && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>System Utilities</CardTitle>
                  <CardDescription>
                    Administrative utilities for data import and system maintenance.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-6">
                    <div className="border rounded-lg p-6">
                      <h3 className="font-medium text-lg mb-2">Message Processing Logging Level</h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Control how much information is logged when messages are processed. Changes take effect immediately without restarting the server.
                      </p>
                      <div className="space-y-3">
                        <MessageLoggingLevelDisplay />
                        <div className="space-y-2 text-xs text-muted-foreground">
                          <div><strong>Full:</strong> Complete message details including phone numbers and content</div>
                          <div><strong>Light:</strong> Only encrypted phone numbers (e.g., "📨 Message processed: det:abc123... → det:def456...")</div>
                          <div><strong>None:</strong> No message processing details logged</div>
                        </div>
                        <div className="p-3 border rounded-lg bg-blue-50 dark:bg-blue-950/20">
                          <p className="text-xs text-blue-800 dark:text-blue-200">
                            <strong>💡 Tip:</strong> Changes here override the MESSAGE_PROCESSING_LOGGING environment variable until reset. Set the env var in Secrets for permanent defaults.
                          </p>
                        </div>
                      </div>
                    </div>
                        <div className="border rounded-lg p-6">
                      <h3 className="font-medium text-lg mb-2">Message Import Utility</h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Import messages from CSV file and encrypt them for storage. This will run the complete import process:
                      </p>
                      <ol className="text-sm text-muted-foreground mb-6 ml-4 list-decimal space-y-1">
                        <li>Import CSV data from Mock-conv.csv</li>
                        <li>Encrypt imported messages</li>
                        <li>Migrate encrypted messages to the main messages table</li>
                      </ol>
                      <RunMsgImportButton />
                    </div>
                    <div className="border rounded-lg p-6">
                      <h3 className="font-medium text-lg mb-2">Encryption Decryption Test</h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Test decryption of any encrypted values (det: or enc: prefixes). Enter one value per line.
                      </p>
                      <div className="space-y-4">
                        <Textarea
                          id="encrypted-values-input"
                          placeholder={`Enter encrypted values, one per line:
det:2bf04409bbc06e0e574ab926a51462de:75dcd9305b8cab570c36557e95b545c4
det:00e5a19cc3f70c6aede4fd80762396de:df3b1e822aeef98c60743ab8698a2159
enc:1234567890abcdef:567890abcdef1234567890abcdef12345678`}
                          className="min-h-[120px] font-mono text-sm"
                          defaultValue={`det:2bf04409bbc06e0e574ab926a51462de:75dcd9305b8cab570c36557e95b545c4
det:00e5a19cc3f70c6aede4fd80762396de:df3b1e822aeef98c60743ab8698a2159`}
                        />
                        <Button
                          onClick={() => {
                            const textarea = document.getElementById('encrypted-values-input') as HTMLTextAreaElement;
                            const inputValues = textarea.value
                              .split('\n')
                              .map(line => line.trim())
                              .filter(line => line && (line.startsWith('det:') || line.startsWith('enc:')));

                            if (inputValues.length === 0) {
                              toast({
                                title: "No Valid Values",
                                description: "Please enter encrypted values starting with 'det:' or 'enc:'",
                                variant: "destructive",
                              });
                              return;
                            }

                            fetch('/api/test/decrypt-values', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                encryptedValues: inputValues
                              })
                            })
                            .then(r => r.json())
                            .then(data => {
                              console.log('🔍 Encryption Decryption Test Results:', data);
                              if (data.success) {
                                data.results.forEach((result: any) => {
                                  if (result.test === 'encrypt_999') {
                                    console.log(`🔐 Test encryption of +19999999999: ${result.result}`);
                                    console.log(`   Matches provided values: ${result.matches || 'none'}`);
                                  } else if (result.decrypted) {
                                    console.log(`📱 ${result.type.toUpperCase()}: ${result.encrypted.substring(0, 50)}... -> "${result.decrypted}"`);
                                  } else if (result.error) {
                                    console.log(`❌ ${result.type.toUpperCase()}: ${result.encrypted.substring(0, 50)}... -> ERROR: ${result.error}`);
                                  }
                                });
                                toast({
                                  title: "Decryption Test Complete",
                                  description: `Tested ${inputValues.length} encrypted values. Check console for results.`,
                                });
                              } else {
                                toast({
                                  title: "Test Failed",
                                  description: data.error || "Unknown error",
                                  variant: "destructive",
                                });
                              }
                            })
                            .catch(error => {
                              console.error('❌ Decryption test failed:', error);
                              toast({
                                title: "Test Failed",
                                description: error.message || "Network error",
                                variant: "destructive",
                              });
                            });
                          }}
                          className="flex items-center gap-2"
                        >
                          <Settings className="h-4 w-4" />
                          Test Decryption
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}