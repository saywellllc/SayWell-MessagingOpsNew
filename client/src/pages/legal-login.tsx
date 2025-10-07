import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation } from 'wouter';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest, queryClient } from '@/lib/queryClient';
import logoPath from "@assets/SayWell_Square_Slogan_Transparent.png";
import OTPInput from '@/components/OTPInput';
import { phoneFormatToDisplay } from '@shared/phoneUtils';

export default function LegalLogin() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');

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

  const requestOtpMutation = useMutation({
    mutationFn: async (phone: string) => {
      const response = await apiRequest('POST', '/api/legal/auth/request-otp', { phoneNumber: phone });
      return response.json();
    },
    onSuccess: () => {
      setStep('otp');
      toast({
        title: "OTP Sent",
        description: "Please check your phone for the verification code.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to send OTP. Please verify your phone number is registered.",
        variant: "destructive",
      });
    },
  });

  const verifyOtpMutation = useMutation({
    mutationFn: async (otp: string) => {
      const cleanPhone = phoneNumber.replace(/\D/g, '');
      const response = await apiRequest('POST', '/api/legal/auth/verify-otp', { 
        phoneNumber: `+1${cleanPhone}`, 
        otpCode: otp 
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        // Force refresh auth status so dashboard sees the fresh session
        queryClient.invalidateQueries({ queryKey: ['/api/legal/auth/status'] });
        
        toast({
          title: "Login Successful",
          description: "Welcome to the Legal Partner Portal.",
        });
        setLocation('/legal/dashboard');
      }
    },
    onError: (error: any) => {
      toast({
        title: "Invalid Code",
        description: error.message || "Please check your verification code and try again.",
        variant: "destructive",
      });
    },
  });

  const formatPhoneNumber = (value: string) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhoneNumber(e.target.value);
    setPhoneNumber(formatted);
  };

  const handleRequestOtp = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneNumber.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      toast({
        title: "Invalid Phone Number",
        description: "Please enter a valid 10-digit phone number.",
        variant: "destructive",
      });
      return;
    }
    
    const apiPhoneNumber = `+1${cleanPhone}`;
    
    // If dev mode and dev phone, skip OTP and login directly
    if (devModeStatus?.devMode && apiPhoneNumber === '+14708278275') {
      toast({
        title: "Dev Mode Login",
        description: "Bypassing OTP verification in development mode.",
      });
      // Simulate successful verification directly
      verifyOtpMutation.mutate('000000');
    } else {
      requestOtpMutation.mutate(apiPhoneNumber);
    }
  };

  const handleVerifyOtp = (otpCode: string) => {
    verifyOtpMutation.mutate(otpCode);
  };

  const handleBackToPhone = () => {
    setStep('phone');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-white p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-4">
          <div className="flex justify-center">
            <img src={logoPath} alt="SayWell" className="h-64 w-auto" />
          </div>
          <div>
            <CardTitle className="text-2xl font-bold text-blue-900">Legal Partner Login</CardTitle>
            <CardDescription>
              Secure access to client message history
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {step === 'phone' ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="123-456-7890"
                  value={phoneNumber}
                  onChange={handlePhoneChange}
                  maxLength={12}
                  required
                />
                <p className="text-sm text-gray-600 mt-1">
                  Enter your registered phone number to receive a text message with your verification code
                </p>
              </div>
              <Button 
                type="submit" 
                className="w-full"
                disabled={requestOtpMutation.isPending}
              >
                {requestOtpMutation.isPending ? 'Sending Code...' : 'Send Verification Code'}
              </Button>
            </form>
          ) : (
            <OTPInput
              phoneNumber={phoneNumber}
              onVerify={handleVerifyOtp}
              onBack={handleBackToPhone}
              isLoading={verifyOtpMutation.isPending}
              onResendOtp={() => {
                const cleanPhone = phoneNumber.replace(/\D/g, '');
                requestOtpMutation.mutate(`+1${cleanPhone}`);
              }}
              isResending={requestOtpMutation.isPending}
              expirationMinutes={3}
              title="Verification Code"
              description="Enter the 6-digit code sent to your phone"
            />
          )}
          
          <div className="text-center border-t pt-4">
            <p className="text-sm text-gray-600 mb-2">
              New legal partner?
            </p>
            <Link href="/legal/signup">
              <Button variant="link" className="text-blue-600 p-0">
                Create New Account
              </Button>
            </Link>
          </div>
          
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