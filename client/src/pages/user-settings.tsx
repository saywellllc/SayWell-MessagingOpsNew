import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Trash2, Plus, Home, LogOut, Image, Shield, Settings } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { apiRequest } from '@/lib/queryClient';
import { useLocation } from 'wouter';

interface Child {
  id: number;
  name: string;
  age: number;
  nickname?: string | null; // Added nickname field
}

interface BlockedTopic {
  id: number;
  topicName: string;
  description: string;
  severity: string;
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

interface Lawyer {
  id: number;
  name: string;
  city: string;
  state: string;
  cellPhone: string;
}

export default function UserSettings() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();

  // Form states
  const [newChildName, setNewChildName] = useState('');
  const [newChildAge, setNewChildAge] = useState('');
  const [newChildNickname, setNewChildNickname] = useState(''); // State for nickname
  const [editingChild, setEditingChild] = useState<number | null>(null);
  const [editChildData, setEditChildData] = useState({ name: '', age: '', nickname: '' });
  const [newTopicName, setNewTopicName] = useState('');
  const [newTopicDescription, setNewTopicDescription] = useState('');

  // Get user auth
  const { data: userAuth, isLoading: authLoading } = useQuery({
    queryKey: ['/api/user/auth/status'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/user/auth/status', {});
      return response.json();
    }
  });

  // Get user config
  const { data: userConfig, isLoading: configLoading, refetch: refetchConfig } = useQuery({
    queryKey: ['/api/user/config'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/user/config', {});
      return response.json();
    },
    enabled: !!userAuth?.authenticated
  });

  // Mutation to update moderation settings
  const updateModerationSettingsMutation = useMutation({
    mutationFn: async (settings: any) => {
      const response = await apiRequest('PUT', '/api/user/config/moderation-settings', settings);
      return response.json();
    },
    onSuccess: async () => {
      await refetchConfig();
      toast({
        title: "Settings Updated",
        description: "Your moderation preferences have been saved.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Unable to update settings.",
        variant: "destructive",
      });
    },
  });

  // Get user profile for media preferences
  const { data: userProfile, isLoading: profileLoading, refetch: refetchProfile } = useQuery({
    queryKey: ['/api/user/profile'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/user/profile', {});
      const data = await response.json();

      // Debug logging
      console.log('User profile response:', data);

      return data;
    },
    enabled: !!userAuth?.authenticated
  });

  // Get available lawyers
  const { data: lawyersData, isLoading: lawyersLoading } = useQuery({
    queryKey: ['/api/user/lawyers'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/user/lawyers', {});
      return response.json();
    },
    enabled: !!userAuth?.authenticated
  });

  // Add child mutation
  const addChildMutation = useMutation({
    mutationFn: async ({ name, age, nickname }: { name: string; age: number; nickname?: string | null }) => {
      const response = await apiRequest('POST', '/api/user/config/children', { name, age, nickname });
      return response.json();
    },
    onSuccess: async () => {
      setNewChildName('');
      setNewChildAge('');
      setNewChildNickname(''); // Clear nickname state
      await refetchConfig();
      toast({
        title: "Child Added",
        description: "Child information has been added successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Unable to add child.",
        variant: "destructive",
      });
    },
  });

  // Update child mutation
  const updateChildMutation = useMutation({
    mutationFn: async ({ childId, name, age, nickname }: { childId: number; name: string; age: number; nickname?: string | null }) => {
      const response = await apiRequest('PUT', `/api/user/config/children/${childId}`, { name, age, nickname });
      return response.json();
    },
    onSuccess: async () => {
      setEditingChild(null);
      setEditChildData({ name: '', age: '', nickname: '' });
      await refetchConfig();
      toast({
        title: "Child Updated",
        description: "Child information has been updated successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Unable to update child.",
        variant: "destructive",
      });
    },
  });

  // Delete child mutation
  const deleteChildMutation = useMutation({
    mutationFn: async (childId: number) => {
      const response = await apiRequest('DELETE', `/api/user/config/children/${childId}`, {});
      return response.json();
    },
    onSuccess: async () => {
      await refetchConfig();
      toast({
        title: "Child Removed",
        description: "Child information has been removed.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Unable to remove child.",
        variant: "destructive",
      });
    },
  });

  // Add blocked topic mutation
  const addTopicMutation = useMutation({
    mutationFn: async ({ topicName, description }: { topicName: string; description: string }) => {
      const response = await apiRequest('POST', '/api/user/config/blocked-topics', { 
        topicName, 
        description, 
        severity: 'medium' // Always default to medium
      });
      return response.json();
    },
    onSuccess: async () => {
      setNewTopicName('');
      setNewTopicDescription('');
      await refetchConfig();
      toast({
        title: "Topic Added",
        description: "Blocked topic has been added successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Unable to add blocked topic.",
        variant: "destructive",
      });
    },
  });

  // Delete blocked topic mutation
  const deleteTopicMutation = useMutation({
    mutationFn: async (topicId: number) => {
      const response = await apiRequest('DELETE', `/api/user/config/blocked-topics/${topicId}`, {});
      return response.json();
    },
    onSuccess: async () => {
      await refetchConfig();
      toast({
        title: "Topic Removed",
        description: "Blocked topic has been removed.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Unable to remove blocked topic.",
        variant: "destructive",
      });
    },
  });

  // Update media preference mutation
  const updateMediaPreferenceMutation = useMutation({
    mutationFn: async ({ acceptsMediaContent }: { acceptsMediaContent: boolean }) => {
      const response = await apiRequest('PUT', '/api/user/profile', {
        acceptsMediaContent,
        displayName: userProfile?.profile?.displayName || null
      });
      return response.json();
    },
    onMutate: async ({ acceptsMediaContent }) => {
      // Cancel any outgoing refetches so they don't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: ['/api/user/profile'] });

      // Snapshot the previous value
      const previousProfile = queryClient.getQueryData(['/api/user/profile']);

      // Optimistically update to the new value
      queryClient.setQueryData(['/api/user/profile'], (old: any) => {
        if (!old) return old;
        return {
          ...old,
          profile: {
            ...old.profile,
            acceptsMediaContent
          }
        };
      });

      return { previousProfile };
    },
    onSuccess: () => {
      toast({
        title: "Preference Updated",
        description: "Your media preference has been updated successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/user/profile'] });
    },
    onError: (error: any, variables, context) => {
      // If the mutation fails, use the context to roll back
      if (context?.previousProfile) {
        queryClient.setQueryData(['/api/user/profile'], context.previousProfile);
      }
      toast({
        title: "Error",
        description: error.message || "Unable to update media preference.",
        variant: "destructive",
      });
    },
  });

  // Update attorney selection mutation
  const updateAttorneyMutation = useMutation({
    mutationFn: async ({ attorneyId }: { attorneyId: number | null }) => {
      const response = await apiRequest('PUT', '/api/user/profile', {
        attorneyId,
        acceptsMediaContent: userProfile?.profile?.acceptsMediaContent ?? true,
        displayName: userProfile?.profile?.displayName || null
      });
      return response.json();
    },
    onMutate: async ({ attorneyId }) => {
      await queryClient.cancelQueries({ queryKey: ['/api/user/profile'] });
      const previousProfile = queryClient.getQueryData(['/api/user/profile']);

      queryClient.setQueryData(['/api/user/profile'], (old: any) => {
        if (!old) return old;
        return {
          ...old,
          profile: {
            ...old.profile,
            attorneyId
          }
        };
      });

      return { previousProfile };
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['/api/user/profile'] });
      toast({
        title: "Attorney Updated",
        description: "Your attorney selection has been updated successfully.",
      });
    },
    onError: (error: any, variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(['/api/user/profile'], context.previousProfile);
      }
      toast({
        title: "Error",
        description: error.message || "Unable to update attorney selection.",
        variant: "destructive",
      });
    },
  });

  const handleAddChild = (e: React.FormEvent) => {
    e.preventDefault();

    if (!newChildName.trim()) {
      toast({
        title: "Name Required",
        description: "Please enter the child's name.",
        variant: "destructive",
      });
      return;
    }

    const age = parseInt(newChildAge);
    if (isNaN(age) || age < 0) {
      toast({
        title: "Invalid Age",
        description: "Please enter a valid age.",
        variant: "destructive",
      });
      return;
    }

    addChildMutation.mutate({ name: newChildName.trim(), age, nickname: newChildNickname.trim() || null });
  };

  const handleAddTopic = (e: React.FormEvent) => {
    e.preventDefault();

    if (!newTopicName.trim()) {
      toast({
        title: "Topic Name Required",
        description: "Please enter a topic name.",
        variant: "destructive",
      });
      return;
    }

    addTopicMutation.mutate({ 
      topicName: newTopicName.trim(), 
      description: newTopicDescription.trim()
    });
  };

  const handleLogout = () => {
    setLocation('/user/login');
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'high': return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300';
      case 'medium': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300';
      case 'low': return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
    }
  };

  if (authLoading || configLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">Loading...</div>
      </div>
    );
  }

  if (!userAuth?.authenticated) {
    setLocation('/user/login');
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-6">
          <div className="flex items-center gap-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLocation('/user/menu')}
              className="flex items-center gap-2"
            >
              <Home className="h-4 w-4" />
              Menu
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                Account Settings
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Manage your communication preferences
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleLogout}
            className="flex items-center gap-2"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>

        <div className="space-y-6">
          {/* Moderation Settings - Moved to Top */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Settings className="h-5 w-5" />
                Moderation Settings
              </CardTitle>
              <CardDescription className="text-sm pt-1">
                Moderation administered uses AI and could misinterpret or make mistakes. Moderation is meant to be used in conjunction with human judgement.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Setting 1: Focus on Children Only */}
              <div className="flex items-start justify-between p-3 border rounded-lg">
                <div className="space-y-0.5 flex-1 pr-4">
                  <div className="font-medium text-sm">Focus discussion exclusively on the children</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">
                    Selecting this option may mean you need to regularly reference your children's names in messages to provide context that your message is actually about the kids.
                  </div>
                </div>
                <Switch
                  checked={userConfig?.moderationSettings?.focusChildrenOnly || false}
                  onCheckedChange={(checked) => {
                    updateModerationSettingsMutation.mutate({
                      focusChildrenOnly: checked,
                      allowPersonalRelationship: checked ? false : userConfig?.moderationSettings?.allowPersonalRelationship
                    });
                  }}
                  disabled={updateModerationSettingsMutation.isPending}
                />
              </div>

              {/* Setting 2: Personal Relationship Discussion */}
              <div className="flex items-start justify-between p-3 border rounded-lg">
                <div className="space-y-0.5 flex-1 pr-4">
                  <div className="font-medium text-sm">Allow discussion about you and your co-parent's personal relationship</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">
                    This can only be enabled if "Focus exclusively on children" is disabled.
                  </div>
                </div>
                <Switch
                  checked={userConfig?.moderationSettings?.allowPersonalRelationship || false}
                  disabled={userConfig?.moderationSettings?.focusChildrenOnly || updateModerationSettingsMutation.isPending}
                  onCheckedChange={(checked) => {
                    updateModerationSettingsMutation.mutate({
                      allowPersonalRelationship: checked
                    });
                  }}
                />
              </div>

              {/* Settings 3 & 4: Profanity in compact grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 p-3 border rounded-lg">
                  <div className="font-medium text-sm">When is profanity allowed?</div>
                  <Select
                    value={userConfig?.moderationSettings?.profanitySetting || 'dont-allow'}
                    onValueChange={(value) => {
                      updateModerationSettingsMutation.mutate({
                        profanitySetting: value,
                        profanityStrictness: value === 'dont-allow' ? 'avoid-all' : userConfig?.moderationSettings?.profanityStrictness
                      });
                    }}
                    disabled={updateModerationSettingsMutation.isPending}
                  >
                    <SelectTrigger className="w-full text-xs h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dont-allow">Never — Block all profanity</SelectItem>
                      <SelectItem value="allow-non-targeting">Only if not hostile — Allow mild profanity as long as it isn't directed at or about the co-parent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2 p-3 border rounded-lg">
                  <div className="font-medium text-sm">How strict should the filter be?</div>
                  <Select
                    value={userConfig?.moderationSettings?.profanityStrictness || 'avoid-all'}
                    disabled={userConfig?.moderationSettings?.profanitySetting === 'dont-allow' || updateModerationSettingsMutation.isPending}
                    onValueChange={(value) => {
                      updateModerationSettingsMutation.mutate({
                        profanityStrictness: value
                      });
                    }}
                  >
                    <SelectTrigger className="w-full text-xs h-9">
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
              <div className="space-y-2 p-3 border rounded-lg">
                <div className="font-medium text-sm">Kindness setting for AI rewrite</div>
                <Select
                  value={userConfig?.moderationSettings?.kindnessSetting || 'nice'}
                  onValueChange={(value) => {
                    updateModerationSettingsMutation.mutate({
                      kindnessSetting: value
                    });
                  }}
                  disabled={updateModerationSettingsMutation.isPending}
                >
                  <SelectTrigger className="w-full text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nice">Be more nice with your wording (please/thank yous)</SelectItem>
                    <SelectItem value="direct">Be more short and to the point</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Children Management */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center justify-between text-lg">
                  Children Information
                  <Badge variant="secondary" className="text-xs">
                    {userConfig?.children?.length || 0} children
                  </Badge>
                </CardTitle>
              </CardHeader>
            <CardContent className="space-y-3">
              {/* Current Children */}
              {userConfig?.children && userConfig.children.length > 0 ? (
                <div className="space-y-2">
                  {userConfig.children.map((child: Child) => (
                    <div 
                      key={child.id}
                      className="border rounded-lg bg-gray-50 dark:bg-gray-800"
                    >
                      {editingChild === child.id ? (
                        <div className="p-2 space-y-2">
                          <div>
                            <Label htmlFor={`edit-name-${child.id}`} className="text-xs">Name</Label>
                            <Input
                              id={`edit-name-${child.id}`}
                              value={editChildData.name}
                              onChange={(e) => setEditChildData(prev => ({ ...prev, name: e.target.value }))}
                              placeholder="Child's name"
                              className="h-8 text-sm"
                            />
                          </div>
                          <div>
                            <Label htmlFor={`edit-age-${child.id}`} className="text-xs">Age</Label>
                            <Input
                              id={`edit-age-${child.id}`}
                              type="number"
                              min="0"
                              max="25"
                              value={editChildData.age}
                              onChange={(e) => setEditChildData(prev => ({ ...prev, age: e.target.value }))}
                              placeholder="Age"
                              className="h-8 text-sm"
                            />
                          </div>
                          <div>
                            <Label htmlFor={`edit-nickname-${child.id}`} className="text-xs">Nicknames</Label>
                            <Input
                              id={`edit-nickname-${child.id}`}
                              value={editChildData.nickname}
                              onChange={(e) => setEditChildData(prev => ({ ...prev, nickname: e.target.value }))}
                              placeholder="e.g., Junior, Ace"
                              className="h-8 text-sm"
                            />
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => {
                                if (editChildData.name.trim()) {
                                  updateChildMutation.mutate({
                                    childId: child.id,
                                    name: editChildData.name.trim(),
                                    age: parseInt(editChildData.age) || 0,
                                    nickname: editChildData.nickname.trim() || null
                                  });
                                }
                              }}
                              disabled={updateChildMutation.isPending || !editChildData.name.trim()}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingChild(null);
                                setEditChildData({ name: '', age: '', nickname: '' });
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between p-3">
                          <div>
                            <div className="font-medium">{child.name}</div>
                            <div className="text-sm text-gray-600 dark:text-gray-400">
                              Age: {child.age}{child.nickname && ` • Nicknames: ${child.nickname}`}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingChild(child.id);
                                setEditChildData({
                                  name: child.name,
                                  age: child.age.toString(),
                                  nickname: child.nickname || ''
                                });
                              }}
                              className="text-blue-600 hover:text-blue-700"
                            >
                              Edit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => deleteChildMutation.mutate(child.id)}
                              disabled={deleteChildMutation.isPending}
                              className="text-red-600 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-gray-500">
                  No children added yet
                </div>
              )}

              <Separator />

              {/* Add Child Form */}
              <form onSubmit={handleAddChild} className="space-y-2">
                <div>
                  <Label htmlFor="childName" className="text-xs">Child's Name</Label>
                  <Input
                    id="childName"
                    value={newChildName}
                    onChange={(e) => setNewChildName(e.target.value)}
                    placeholder="Enter child's name"
                    disabled={addChildMutation.isPending}
                    className="h-8 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="childAge" className="text-xs">Age</Label>
                  <Input
                    id="childAge"
                    type="number"
                    min="0"
                    max="25"
                    value={newChildAge}
                    onChange={(e) => setNewChildAge(e.target.value)}
                    placeholder="Age"
                    disabled={addChildMutation.isPending}
                    className="h-8 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="childNickname" className="text-xs">Nicknames</Label>
                  <Input
                    id="childNickname"
                    value={newChildNickname}
                    onChange={(e) => setNewChildNickname(e.target.value)}
                    placeholder="e.g., Junior, Ace"
                    disabled={addChildMutation.isPending}
                    className="h-8 text-sm"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={addChildMutation.isPending}
                  className="w-full flex items-center gap-2"
                >
                  <Plus className="h-4 w-4" />
                  {addChildMutation.isPending ? 'Adding...' : 'Add Child'}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Blocked Topics Management */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center justify-between text-lg">
                  Topics to Avoid
                  <Badge variant="secondary" className="text-xs">
                    {userConfig?.blockedTopics?.length || 0} topics
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs pt-1">
                  If your co-parent attempts to send a message about one of these topics that is blocked, they will see a message that says: "The message mentions a topic that has been added as an off-limits topic for discussion."
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
              {/* Current Topics */}
              {userConfig?.blockedTopics && userConfig.blockedTopics.length > 0 ? (
                <div className="space-y-2 max-h-80 overflow-y-auto border rounded-lg p-2 bg-gray-50 dark:bg-gray-800">
                  {userConfig.blockedTopics.map((topic: BlockedTopic) => (
                    <div 
                      key={topic.id}
                      className="p-2 border rounded-lg bg-white dark:bg-gray-900"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="font-medium">{topic.topicName}</div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => deleteTopicMutation.mutate(topic.id)}
                          disabled={deleteTopicMutation.isPending}
                          className="text-red-600 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      {topic.description && (
                        <div className="text-sm text-gray-600 dark:text-gray-400">
                          {topic.description}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-gray-500">
                  No blocked topics configured
                </div>
              )}

              <Separator />

              {/* Add Topic Form */}
              <form onSubmit={handleAddTopic} className="space-y-2">
                <div>
                  <Label htmlFor="topicName" className="text-xs">Topic Name</Label>
                  <Input
                    id="topicName"
                    value={newTopicName}
                    onChange={(e) => setNewTopicName(e.target.value)}
                    placeholder="e.g., Work discussions"
                    disabled={addTopicMutation.isPending}
                    className="h-8 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="topicDescription" className="text-xs">Description</Label>
                  <Textarea
                    id="topicDescription"
                    value={newTopicDescription}
                    onChange={(e) => setNewTopicDescription(e.target.value)}
                    placeholder="ex: I dont want to talk my mother in law (Rachel)"
                    disabled={addTopicMutation.isPending}
                    rows={2}
                    className="text-sm"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={addTopicMutation.isPending}
                  className="w-full flex items-center gap-2"
                >
                  <Plus className="h-4 w-4" />
                  {addTopicMutation.isPending ? 'Adding...' : 'Add Blocked Topic'}
                </Button>
              </form>
            </CardContent>
          </Card>

          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Media Preferences */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Image className="h-5 w-5" />
                  Media Preferences
                </CardTitle>
              </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="space-y-0.5">
                    <div className="font-medium text-sm">Accept Media Content</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">
                      Allow photos, videos, and audio messages
                    </div>
                  </div>
                  <Switch
                    checked={userProfile?.profile?.acceptsMediaContent ?? true}
                    onCheckedChange={(checked) => {
                      updateMediaPreferenceMutation.mutate({ acceptsMediaContent: checked });
                    }}
                    disabled={updateMediaPreferenceMutation.isPending}
                  />
                </div>

                {userProfile?.profile?.acceptsMediaContent === false && (
                  <div className="p-2 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                    <div className="text-xs text-yellow-800 dark:text-yellow-200">
                      <strong>Media Blocked:</strong> Photos, videos, and audio won't be received.
                    </div>
                  </div>
                )}

                {userProfile?.profile?.acceptsMediaContent !== false && (
                  <div className="p-2 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                    <div className="text-xs text-green-800 dark:text-green-200">
                      <strong>Media Allowed:</strong> You'll receive all message types.
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Attorney Selection */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Shield className="h-5 w-5" />
                  Attorney Access
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-3">
                  <div className="p-2 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg">
                    <div className="text-xs text-blue-800 dark:text-blue-200">
                      <strong>Legal Partner Access:</strong> Selecting an attorney grants them access to view your message history. Revocable anytime.
                    </div>
                  </div>

                  <div className="space-y-2">
                  <label className="block text-sm font-medium">
                    Select Attorney
                  </label>

                  <Select
                    value={userProfile?.profile?.attorneyId?.toString() || "none"}
                    onValueChange={(value) => {
                      const attorneyId = value === "none" ? null : parseInt(value);
                      updateAttorneyMutation.mutate({ attorneyId });
                    }}
                    disabled={updateAttorneyMutation.isPending || lawyersLoading}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select an attorney..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None selected</SelectItem>
                      {lawyersData?.lawyers?.map((lawyer: Lawyer) => (
                        <SelectItem key={lawyer.id} value={lawyer.id.toString()}>
                          {lawyer.name} - {lawyer.city}, {lawyer.state}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {updateAttorneyMutation.isPending && (
                    <div className="text-sm text-gray-600 dark:text-gray-400">
                      Updating attorney selection...
                    </div>
                  )}

                  {userProfile?.profile?.attorneyId && (
                    <div className="p-2 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                      <div className="text-xs text-green-800 dark:text-green-200">
                        <strong>Access Granted:</strong> Selected attorney can view your messages.
                      </div>
                    </div>
                  )}

                  {!userProfile?.profile?.attorneyId && (
                    <div className="p-2 bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg">
                      <div className="text-xs text-gray-800 dark:text-gray-200">
                        <strong>No Access:</strong> No attorney has access to messages.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          </div>
        </div>

        {/* Help Section */}
        <Card className="mt-6 bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
          <CardHeader>
            <CardTitle className="text-blue-900 dark:text-blue-100">
              How It Works
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="text-blue-800 dark:text-blue-200 text-sm">
              <strong>Children Information:</strong> This helps our AI understand family context and improve message filtering for child-related communications.
            </div>
            <div className="text-blue-800 dark:text-blue-200 text-sm">
              <strong>Blocked Topics:</strong> Message filtering logic will steer conversations away from these topics.
            </div>
            <div className="text-blue-800 dark:text-blue-200 text-sm">
              <strong>Media Preferences:</strong> Control whether you receive photos, videos, and audio messages in your SayWell conversations. If you choose not to receive media and your co-parent attempts to send media, they will receive a message that says: "Your message was delivered, but photos/videos were not sent. The recipient has chosen not to receive photos, videos, or audio messages.". 
            </div>
            <div className="text-blue-800 dark:text-blue-200 text-sm">
              Changes to your settings take effect immediately and apply to all future messages.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}