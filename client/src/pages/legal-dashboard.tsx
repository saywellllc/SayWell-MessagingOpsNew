import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { LogOut, MessageSquare, User, Phone, Calendar } from "lucide-react";
import { Link, useLocation } from "wouter";
import logoPath from "@assets/SayWell_Square_Slogan_Transparent.png";
import MessageHistory from '@/components/MessageHistory';
import { phoneFormatToDisplay } from '@shared/phoneUtils';

interface Client {
  id: number;
  phoneNumber: string;
  displayName: string | null;
  createdAt: string;
}

interface Message {
  id: number;
  timestamp: string;
  fromPhone: string;
  toPhone: string;
  originalMessage: string;
  finalMessage: string;
  moderationAction: string;
  status: string;
}

interface LawyerProfile {
  id: number;
  name: string;
  city: string;
  state: string;
  cellPhone: string;
}

export default function LegalDashboard() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [selectedClient, setSelectedClient] = useState<string>('');

  // Format phone number to US 10-digit format
  const formatPhoneNumber = (phone: string): string => {
    if (!phone) return phone;
    
    // Remove all non-digit characters
    const digits = phone.replace(/\D/g, '');
    
    // Format as (XXX) XXX-XXXX for 10-digit US numbers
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
  
  // Get lawyer auth status
  const { data: lawyerAuth, isLoading: authLoading, error: authError } = useQuery({
    queryKey: ['/api/legal/auth/status'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/legal/auth/status', {});
      const result = await response.json();
      console.log('Legal auth check result:', result);
      return result;
    }
  });

  // Get lawyer profile
  const { data: lawyerProfile, isLoading: profileLoading } = useQuery({
    queryKey: ['/api/legal/profile'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/legal/profile', {});
      return response.json();
    },
    enabled: !!lawyerAuth?.authenticated
  });

  // Get clients list
  const { data: clients, isLoading: clientsLoading } = useQuery({
    queryKey: ['/api/legal/clients'],
    queryFn: async () => {
      const response = await apiRequest('GET', '/api/legal/clients', {});
      return response.json();
    },
    enabled: !!lawyerAuth?.authenticated
  });



  const logoutMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/legal/auth/logout', {});
      return response.json();
    },
    onSuccess: () => {
      queryClient.clear();
      setLocation('/legal/login');
    },
  });





  // Debug logging
  console.log('Legal Dashboard state:', {
    authLoading,
    profileLoading,
    lawyerAuth,
    authError
  });

  // Show loading only while auth is loading (don't wait for profile)
  if (authLoading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  // Check authentication after auth query completes
  if (!lawyerAuth?.authenticated) {
    console.log('Authentication check failed:', lawyerAuth);
    return <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <p className="mb-4">Authentication required.</p>
        <Link href="/legal/login">
          <Button>Go to Login</Button>
        </Link>
      </div>
    </div>;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <img src={logoPath} alt="SayWell" className="h-16" />
            <div>
              <h1 className="text-xl font-semibold text-gray-900">Legal Partner Portal</h1>
              <p className="text-sm text-gray-600">
                {lawyerProfile?.name ? `${lawyerProfile.name} • ${lawyerProfile.city}, ${lawyerProfile.state}` : 'Loading profile...'}
              </p>
            </div>
          </div>
          <Button onClick={() => logoutMutation.mutate()} variant="outline" size="sm">
            <LogOut className="h-4 w-4 mr-2" />
            Logout
          </Button>
        </div>
      </header>

      <div className="container mx-auto p-6 space-y-6">
        {/* Client Selection */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <User className="h-5 w-5 mr-2" />
              Client Selection
            </CardTitle>
            <CardDescription>
              Select a client to view their message history. Only clients who have granted you access will appear here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {clientsLoading ? (
              <div>Loading clients...</div>
            ) : (
              <Select value={selectedClient} onValueChange={setSelectedClient}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a client to view their messages" />
                </SelectTrigger>
                <SelectContent>
                  {clients?.clients?.map((client: Client) => (
                    <SelectItem key={client.id} value={client.phoneNumber}>
                      <div className="flex items-center space-x-2">
                        <span>{client.displayName || `Client ${client.phoneNumber.slice(-4)}`}</span>
                        <span className="text-gray-500 text-sm">{phoneFormatToDisplay(client.phoneNumber)}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {clients?.clients?.length === 0 && (
              <p className="text-gray-500 text-sm mt-2">
                No clients have granted you access yet. Clients must select you as their attorney in their user settings.
              </p>
            )}
          </CardContent>
        </Card>



        {/* Messages Display - Using Unified MessageHistory Component */}
        {selectedClient && (
          <MessageHistory
            clientPhone={selectedClient}
            title={`Messages for ${clients?.clients?.find((c: Client) => c.phoneNumber === selectedClient)?.displayName || 'Client'}`}
            description="Review communication history and export records"
            enableAISearch={true}
            enableKeywordSearch={true}
            enablePDFExport={true}
            className="w-full"
          />
        )}
      </div>
    </div>
  );
}