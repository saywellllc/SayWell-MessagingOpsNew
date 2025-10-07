import React from 'react';
import { Button } from "@/components/ui/button";
import { Home, LogOut } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';
import { useLocation } from 'wouter';
import MessageHistory from '@/components/MessageHistory';

export default function UserMessages() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  
  // Get user's phone number from auth
  const { data: userAuth, isLoading: authLoading } = useQuery({
    queryKey: ['/api/user/auth/status'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/user/auth/status');
      return response.json();
    },
    retry: 1,
    retryDelay: 1000,
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/user/auth/logout', {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Logged Out",
        description: "You have been successfully logged out.",
      });
      setLocation('/user/login');
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Unable to log out. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  if (authLoading) {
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
      <div className="max-w-6xl mx-auto">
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
                Message History
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Search and review your communication history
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

        {/* Message History Component */}
        <MessageHistory
          userPhone={userAuth.phoneNumber}
          title="Your Messages"
          description="Search through your message history with keyword or AI-powered search"
          enableAISearch={true}
          enableKeywordSearch={true}
          enablePDFExport={true}
          className="w-full"
        />
      </div>
    </div>
  );
}