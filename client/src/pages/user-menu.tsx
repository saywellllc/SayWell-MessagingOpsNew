import React, { useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageSquare, Settings, LogOut } from "lucide-react";
import { useLocation } from 'wouter';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';
import { useToast } from "@/hooks/use-toast";

// Helper function to format phone numbers for display
function phoneFormatToDisplay(phoneNumber) {
  if (!phoneNumber) return '';
  // Assuming phoneNumber is in E.164 format (+1XXXXXXXXXX) or just XXXXXXXXXX
  const cleaned = phoneNumber.replace(/\D/g, '');
  const match = cleaned.match(/^(\d{1})(\d{3})(\d{3})(\d{4})$/);
  if (match) {
    // If it starts with '1', we assume it's a US number and format it
    // Otherwise, we might want to handle international numbers differently or just return as is.
    // For this specific case, we assume +1 prefix is handled by backend and we only need to format the rest.
    // If the cleaned number has 11 digits and starts with 1, we might want to format it as +1-XXX-XXX-XXXX or similar.
    // For now, let's focus on the XXX-XXX-XXXX format as requested for display.
    const numberPart = cleaned.startsWith('1') ? cleaned.substring(1) : cleaned;
    const displayMatch = numberPart.match(/^(\d{3})(\d{3})(\d{4})$/);
    if (displayMatch) {
      return `${displayMatch[1]}-${displayMatch[2]}-${displayMatch[3]}`;
    }
  }
  // Fallback for numbers that don't fit the expected pattern or are shorter/longer
  return phoneNumber; 
}


export default function UserMenu() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();

  // Check authentication status
  const { data: userAuth, isLoading: authLoading, error: authError } = useQuery({
    queryKey: ['/api/user/auth/status'],
    queryFn: async () => {
      try {
        const response = await apiRequest('GET', '/api/user/auth/status');
        const data = await response.json();
        console.log('UserMenu auth check result:', data);
        return data;
      } catch (error) {
        console.error('UserMenu auth check error:', error);
        throw error;
      }
    },
    retry: 1, // Only retry once
    retryDelay: 1000, // 1 second delay
  });

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !userAuth?.authenticated) {
      setLocation('/user/login');
    }
  }, [authLoading, userAuth?.authenticated, setLocation]);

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
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
              SayWell Portal
            </h1>
            <p className="text-gray-600 dark:text-gray-400 mt-2">
              Manage your communication settings and view your message history
            </p>
          </div>
          <Button 
            variant="outline" 
            onClick={handleLogout}
            disabled={logoutMutation.isPending}
            className="flex items-center gap-2"
          >
            <LogOut className="h-4 w-4" />
            {logoutMutation.isPending ? 'Logging out...' : 'Logout'}
          </Button>
        </div>

        {/* Menu Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="hover:shadow-lg transition-shadow cursor-pointer">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                  <MessageSquare className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <CardTitle>Message Search</CardTitle>
                  <CardDescription>
                    Search and export your message history
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                View, search, and export your communication history. Generate PDF reports for your records.
              </p>
              <Button 
                onClick={() => setLocation('/user/messages')}
                className="w-full"
              >
                Access Message Search
              </Button>
            </CardContent>
          </Card>

          <Card className="hover:shadow-lg transition-shadow cursor-pointer">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 bg-green-100 dark:bg-green-900 rounded-lg">
                  <Settings className="h-6 w-6 text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <CardTitle>Account Settings</CardTitle>
                  <CardDescription>
                    Manage your communication preferences
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                Configure blocked topics, manage children information, and customize your communication settings.
              </p>
              <Button 
                onClick={() => setLocation('/user/settings')}
                className="w-full"
              >
                Access Settings
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Help Section */}
        <Card className="mt-8 bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
          <CardHeader>
            <CardTitle className="text-blue-900 dark:text-blue-100">
              Need Help?
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-blue-800 dark:text-blue-200 text-sm">
              If you have questions about your account or need technical support, 
              please contact us at{' '}
              <a 
                href="mailto:support@justsaywell.com" 
                className="font-medium underline hover:no-underline"
              >
                support@justsaywell.com
              </a>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}