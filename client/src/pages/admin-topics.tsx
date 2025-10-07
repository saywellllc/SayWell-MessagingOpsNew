import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Trash2, Plus, Edit, Save, X, Search, Users, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useLocation } from 'wouter';
import { phoneFormatToDisplay } from '@shared/phoneUtils';

interface BlockedTopic {
  id: number;
  parentPhone: string;
  topicName: string;
  topicDescription: string;
  severity: 'low' | 'medium' | 'high';
  isActive: boolean;
  addedAt: string;
}

interface User {
  id: number;
  username: string;
  phoneNumber: string;
  isActive: boolean;
  createdAt: string;
}

interface Child {
  id: number;
  parentPhone: string;
  childName: string;
  childAge?: number;
  addedAt: string;
  isActive: boolean;
}

export default function AdminTopics() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [selectedUser, setSelectedUser] = useState<string>('');
  const [editingTopic, setEditingTopic] = useState<number | null>(null);
  const [editingTopicData, setEditingTopicData] = useState<{ topicDescription: string; severity: string } | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  
  // Form state for new/edit topic
  const [formData, setFormData] = useState({
    topicName: '',
    topicDescription: '',
    severity: 'medium' as 'low' | 'medium' | 'high'
  });

  const [childFormData, setChildFormData] = useState({
    childName: '',
    childAge: ''
  });

  const [showChildForm, setShowChildForm] = useState(false);

  // Fetch active users from active relationships only
  const { data: relationshipsData } = useQuery<any>({
    queryKey: ['/api/admin/relationships/list'],
  });

  // Format phone number to US 10-digit format
  const formatPhoneNumber = (phone: string): string => {
    if (!phone) return phone;
    
    // Remove all non-digit characters
    const digits = phone.replace(/\D/g, '');
    
    // Format as (XXX)XXX-XXXX for 10-digit US numbers
    if (digits.length === 10) {
      return `(${digits.slice(0, 3)})${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    
    // For 11-digit numbers starting with 1, format the last 10 digits
    if (digits.length === 11 && digits.startsWith('1')) {
      const lastTen = digits.slice(1);
      return `(${lastTen.slice(0, 3)})${lastTen.slice(3, 6)}-${lastTen.slice(6)}`;
    }
    
    // Return original if not a standard US number
    return phone;
  };

  // Extract unique active users from relationships
  const activeUsers = useMemo(() => {
    if (!relationshipsData?.relationships || !Array.isArray(relationshipsData.relationships)) {
      return [];
    }
    
    return relationshipsData.relationships
      .filter((rel: any) => rel.status === 'Active')
      .flatMap((rel: any) => {
        const users = [];
        if (rel.parent_a_phone) {
          users.push({ phoneNumber: rel.parent_a_phone, label: phoneFormatToDisplay(rel.parent_a_phone) });
        }
        if (rel.parent_b_phone && rel.parent_b_phone !== 'TALKBACK' && rel.parent_b_phone !== null) {
          users.push({ phoneNumber: rel.parent_b_phone, label: phoneFormatToDisplay(rel.parent_b_phone) });
        }
        return users;
      })
      .filter((user: any, index: number, self: any[]) => 
        // Remove duplicates
        index === self.findIndex((u: any) => u?.phoneNumber === user?.phoneNumber)
      );
  }, [relationshipsData]);

  // Fetch blocked topics for selected user
  const { data: blockedTopics = [], isLoading } = useQuery<BlockedTopic[]>({
    queryKey: ['/api/admin/blocked-topics', selectedUser],
    enabled: !!selectedUser,
  });

  // Fetch children for selected user
  const { data: children = [], isLoading: childrenLoading } = useQuery<Child[]>({
    queryKey: ['/api/admin/children', selectedUser],
    enabled: !!selectedUser,
  });

  // Create blocked topic mutation
  const createTopicMutation = useMutation({
    mutationFn: async (data: { parentPhone: string; topicName: string; topicDescription: string; severity: string }) => {
      const response = await fetch('/api/admin/blocked-topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error('Failed to create topic');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      setFormData({ topicName: '', topicDescription: '', severity: 'medium' });
      setShowAddForm(false);
      toast({ title: 'Topic added successfully' });
    },
    onError: () => {
      toast({ title: 'Failed to add topic', variant: 'destructive' });
    },
  });

  // Update blocked topic mutation
  const updateTopicMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<BlockedTopic> }) => {
      const response = await fetch(`/api/admin/blocked-topics/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error('Failed to update topic');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      cancelEditing();
      toast({ title: 'Topic updated successfully' });
    },
    onError: () => {
      toast({ title: 'Failed to update topic', variant: 'destructive' });
    },
  });

  // Delete blocked topic mutation
  const deleteTopicMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await fetch(`/api/admin/blocked-topics/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete topic');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/blocked-topics', selectedUser] });
      toast({ title: 'Topic deleted successfully' });
    },
    onError: () => {
      toast({ title: 'Failed to delete topic', variant: 'destructive' });
    },
  });

  // Children mutations
  const createChildMutation = useMutation({
    mutationFn: async (childData: { parentPhone: string; childName: string; childAge?: number }) => {
      const response = await fetch('/api/admin/children', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(childData),
      });
      if (!response.ok) throw new Error('Failed to create child');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin/children', selectedUser] });
      setChildFormData({ childName: '', childAge: '' });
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
      const response = await fetch(`/api/admin/children/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete child');
      return response.json();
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !formData.topicName.trim()) return;

    createTopicMutation.mutate({
      parentPhone: selectedUser,
      topicName: formData.topicName.trim(),
      topicDescription: formData.topicDescription.trim(),
      severity: formData.severity,
    });
  };

  const handleUpdate = (topicId: number) => {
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
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-4 mb-2">
            <Button 
              variant="ghost" 
              size="sm"
              onClick={() => setLocation('/adminsw')}
              className="flex items-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Admin
            </Button>
          </div>
          <h1 className="text-3xl font-bold">User Configuration</h1>
          <p className="text-muted-foreground">
            Configure blocked topics and children's names for enhanced AI moderation. Settings are used to personalize OpenAI prompts.
          </p>
        </div>
      </div>

      {/* User Selection */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Select User
          </CardTitle>
          <CardDescription>
            Choose a user from active relationships to configure their blocked topics for AI moderation
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label htmlFor="user-select">User Phone Number</Label>
              <Select value={selectedUser} onValueChange={setSelectedUser}>
                <SelectTrigger>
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
                No active relationships found. Create relationships in the admin dashboard first.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {selectedUser && (
        <>
          {/* Add New Topic */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Plus className="h-5 w-5" />
                  Add Blocked Topic
                </span>
                <Button 
                  variant={showAddForm ? "outline" : "default"}
                  onClick={() => setShowAddForm(!showAddForm)}
                >
                  {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {showAddForm ? 'Cancel' : 'Add Topic'}
                </Button>
              </CardTitle>
              <CardDescription>
                Add topics that should be blocked or moderated in this user's conversations
              </CardDescription>
            </CardHeader>
            {showAddForm && (
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="topic-name">Topic Name *</Label>
                      <Input
                        id="topic-name"
                        value={formData.topicName}
                        onChange={(e) => setFormData(prev => ({ ...prev, topicName: e.target.value }))}
                        placeholder="e.g., school grades, medical expenses"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="severity">Severity Level</Label>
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
                    <Label htmlFor="topic-description">Description (what AI needs to understand)</Label>
                    <Textarea
                      id="topic-description"
                      value={formData.topicDescription}
                      onChange={(e) => setFormData(prev => ({ ...prev, topicDescription: e.target.value }))}
                      placeholder="Detailed description for AI to understand what to block (e.g., 'discussions about her mother Jill and family drama')"
                      className="min-h-[80px]"
                    />
                  </div>
                  <Button 
                    type="submit" 
                    disabled={createTopicMutation.isPending || !formData.topicName.trim()}
                    className="w-full md:w-auto"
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
              <CardTitle>Topics to Avoid ({blockedTopics.length})</CardTitle>
              <CardDescription>
                These topics will be appended to OpenAI prompts: "Also block conversation around topics {blockedTopics.map(t => t.topicName).join(', ')}"
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="text-center py-8">Loading topics...</div>
              ) : blockedTopics.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No blocked topics configured for this user
                </div>
              ) : (
                <div className="space-y-4">
                  {blockedTopics.map((topic) => (
                    <div key={topic.id} className="border rounded-lg p-4 space-y-3">
                      <div className="flex items-start justify-between">
                        <div className="flex-1 space-y-2">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold">{topic.topicName}</h3>
                            <Badge className={getSeverityColor(topic.severity)}>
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
                                className="min-h-[60px]"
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
                                <SelectTrigger className="w-48">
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
                                <p className="text-sm text-muted-foreground">{topic.topicDescription}</p>
                              )}
                              <p className="text-xs text-muted-foreground">
                                Added: {new Date(topic.addedAt).toLocaleDateString()}
                              </p>
                            </>
                          )}
                        </div>
                        
                        <div className="flex items-center gap-2">
                          {editingTopic === topic.id ? (
                            <>
                              <Button
                                size="sm"
                                onClick={() => handleUpdate(topic.id)}
                                disabled={updateTopicMutation.isPending}
                              >
                                <Save className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={cancelEditing}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => startEditing(topic)}
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Dialog>
                                <DialogTrigger asChild>
                                  <Button size="sm" variant="outline">
                                    <Trash2 className="h-4 w-4" />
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

          {/* OpenAI Prompt Preview */}
          {blockedTopics.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>OpenAI Prompt Integration</CardTitle>
                <CardDescription>
                  Preview of how topic descriptions (not titles) are used in OpenAI moderation prompts
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="bg-muted p-4 rounded-lg">
                  <p className="text-sm font-mono">
                    "Also block conversation around topics: {blockedTopics
                      .filter(t => t.topicDescription)
                      .map(t => {
                        const action = t.severity === 'high' ? 'BLOCK immediately' : 
                                      t.severity === 'medium' ? 'REWRITE to redirect' : 
                                      'consider blocking';
                        return `${t.topicDescription} (${action})`;
                      })
                      .join(', ')}"
                  </p>
                </div>
                <div className="mt-4 space-y-2">
                  <h4 className="font-semibold">Severity Actions:</h4>
                  <ul className="text-sm space-y-1">
                    <li><Badge className={getSeverityColor('high')}>High</Badge> - Messages immediately blocked</li>
                    <li><Badge className={getSeverityColor('medium')}>Medium</Badge> - Messages rewritten to redirect conversation</li>
                    <li><Badge className={getSeverityColor('low')}>Low</Badge> - AI considers blocking/rewriting</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Children Management Section */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Children Names ({children.length})
                </span>
                <Button 
                  variant={showChildForm ? "outline" : "default"}
                  onClick={() => setShowChildForm(!showChildForm)}
                >
                  {showChildForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {showChildForm ? 'Cancel' : 'Add Child'}
                </Button>
              </CardTitle>
              <CardDescription>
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
                      childAge: childFormData.childAge ? parseInt(childFormData.childAge) : undefined
                    });
                  }
                }} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="child-name">Child's Name *</Label>
                      <Input
                        id="child-name"
                        value={childFormData.childName}
                        onChange={(e) => setChildFormData(prev => ({ ...prev, childName: e.target.value }))}
                        placeholder="e.g., Emma, Jake"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="child-age">Age (optional)</Label>
                      <Input
                        id="child-age"
                        type="number"
                        min="0"
                        max="25"
                        value={childFormData.childAge}
                        onChange={(e) => setChildFormData(prev => ({ ...prev, childAge: e.target.value }))}
                        placeholder="e.g., 8"
                      />
                    </div>
                  </div>
                  <Button 
                    type="submit" 
                    disabled={createChildMutation.isPending || !childFormData.childName.trim()}
                    className="w-full md:w-auto"
                  >
                    {createChildMutation.isPending ? 'Adding...' : 'Add Child'}
                  </Button>
                </form>
              </CardContent>
            )}
            <CardContent>
              {childrenLoading ? (
                <div className="text-center py-4">Loading children...</div>
              ) : children.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No children added yet</p>
                  <p className="text-sm">Add children to provide context for AI moderation</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {children.map((child) => (
                    <div key={child.id} className="flex items-center justify-between p-3 bg-muted rounded-lg">
                      <div>
                        <span className="font-medium">{child.childName}</span>
                        {child.childAge && <span className="text-muted-foreground ml-2">(age {child.childAge})</span>}
                        <p className="text-xs text-muted-foreground">
                          Added: {new Date(child.addedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => deleteChildMutation.mutate(child.id)}
                        disabled={deleteChildMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}