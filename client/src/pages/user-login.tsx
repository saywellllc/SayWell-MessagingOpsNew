import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';
import { useLocation } from 'wouter';
import saywellLogo from "@assets/SayWell_Square_Slogan_Transparent.png";
import OTPInput from '@/components/OTPInput';
import { phoneFormatToStore, phoneFormatToDisplay } from '@shared/phoneUtils';

export default function UserLogin() {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const { toast } = useToast();
  const [location, setLocation] = useLocation();

  // Check if dev mode is enabled
  const { data: devModeStatus } = useQuery({
    queryKey: ['/api/dev-mode-status'],
    queryFn: async () => {
      try {
        const response = await apiRequest('GET', '/api/dev-mode-status');
        return response.json();
      } catch (error) {
        return { devMode: false };
      }
    }
  });



  // Send OTP mutation
  const sendOtpMutation = useMutation({
    mutationFn: async (phone: string) => {
      const response = await apiRequest('POST', '/api/user/auth/send-otp', { phoneNumber: phone });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        setShowOtpInput(true);
        toast({
          title: "Code Sent",
          description: "A verification code has been sent to your phone.",
        });
      } else {
        // Don't reveal if phone number exists or not for security
        toast({
          title: "Unable to Send Code",
          description: "Please check your phone number and try again.",
          variant: "destructive",
        });
      }
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: "Unable to send verification code. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Verify OTP mutation
  const verifyOtpMutation = useMutation({
    mutationFn: async (code: string) => {
      try {
        const apiPhoneNumber = phoneFormatToStore(phoneNumber);
        const response = await apiRequest('POST', '/api/user/auth/verify-otp', { 
          phoneNumber: apiPhoneNumber, 
          otpCode: code 
        });
        const data = await response.json();
        return data;
      } catch (error) {
        console.error('OTP verification error:', error);
        throw error;
      }
    },
    onSuccess: (data) => {
      try {
        if (data.success) {
          toast({
            title: "Login Successful",
            description: "Welcome to SayWell!",
          });
          setLocation('/user/menu');
        } else {
          toast({
            title: "Invalid Code",
            description: data.message || "Please check your code and try again.",
            variant: "destructive",
          });
        }
      } catch (error) {
        console.error('OTP success handler error:', error);
        toast({
          title: "Error",
          description: "Login processing failed. Please try again.",
          variant: "destructive",
        });
      }
    },
    onError: (error: any) => {
      console.error('OTP mutation error:', error);
      toast({
        title: "Error",
        description: error.message || "Unable to verify code. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSendOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber.trim()) {
      toast({
        title: "Phone Number Required",
        description: "Please enter your phone number.",
        variant: "destructive",
      });
      return;
    }

    // Check if this is dev mode and the dev phone number
    const apiPhoneNumber = phoneFormatToStore(phoneNumber);
    if (!apiPhoneNumber) {
      toast({
        title: "Invalid Phone Number",
        description: "Please enter a valid US phone number.", 
        variant: "destructive",
      });
      return;
    }

    // If dev mode and dev phone, skip OTP and login directly
    if (devModeStatus?.devMode && apiPhoneNumber === '+14708278275') {
      toast({
        title: "Dev Mode Login",
        description: "Bypassing OTP verification in development mode.",
      });
      // Simulate successful verification directly
      verifyOtpMutation.mutate('000000');
    } else {
      sendOtpMutation.mutate(apiPhoneNumber);
    }
  };

  const handleVerifyOtp = (otpCode: string) => {
    verifyOtpMutation.mutate(otpCode);
  };

  const handleBackToPhone = () => {
    setShowOtpInput(false);
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    // Extract digits and format using the existing utility
    const digits = value.replace(/\D/g, '');

    // Format progressively as user types
    if (digits.length <= 3) {
      setPhoneNumber(digits);
    } else if (digits.length <= 6) {
      setPhoneNumber(`${digits.slice(0, 3)}-${digits.slice(3)}`);
    } else if (digits.length <= 10) {
      setPhoneNumber(`${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`);
    } else {
      // Use phoneFormatToDisplay for complete numbers
      const formatted = phoneFormatToStore(digits);
      if (formatted) {
        setPhoneNumber(phoneFormatToDisplay(formatted).replace(/^\+1/, ''));
      }
    }
  };


  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <img 
              src={saywellLogo} 
              alt="SayWell Logo" 
              className="h-128 sm:h-40 md:h-48 w-auto max-w-full"
            />
          </div>
          <CardTitle className="text-2xl font-bold">User Login</CardTitle>
          <CardDescription>
            Enter your phone number to access personalization settings and message history
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!showOtpInput ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="(555) 123-4567"
                  value={phoneNumber}
                  onChange={handlePhoneChange}
                  disabled={sendOtpMutation.isPending}
                />
              </div>
              <Button 
                type="submit" 
                className="w-full" 
                disabled={sendOtpMutation.isPending}
              >
                {sendOtpMutation.isPending ? 'Sending...' : 'Send Verification Code'}
              </Button>
            </form>
          ) : (
            <OTPInput
              phoneNumber={phoneNumber}
              onVerify={handleVerifyOtp}
              onBack={handleBackToPhone}
              isLoading={verifyOtpMutation.isPending}
              onResendOtp={() => {
                const apiPhoneNumber = phoneFormatToStore(phoneNumber);
                if (apiPhoneNumber) {
                  sendOtpMutation.mutate(apiPhoneNumber);
                  }
                }}
              isResending={sendOtpMutation.isPending}
              expirationMinutes={3}
              title="Verification Code"
              description="Enter the 6-digit code sent to your phone"
            />
          )}

          {/* Development Mode Indicator */}
          {devModeStatus?.devMode && (
            <div className="mt-4 p-2 bg-red-100 border border-red-300 rounded text-center text-xs text-red-700 font-medium">
              DEV MODE
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}