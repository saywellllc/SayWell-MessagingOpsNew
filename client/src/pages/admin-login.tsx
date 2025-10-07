import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";
import OTPInput from '@/components/OTPInput';

export default function LoginPage() {
  const [, setLocation] = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const phoneNumber = "+14708278275"; // Admin phone number
  const [error, setError] = useState("");
  const [step, setStep] = useState(1); // 1: credentials, 2: OTP
  const [otp, setOtp] = useState("");
  
  // Load reCAPTCHA script dynamically (only in production)
  useEffect(() => {
    // Skip reCAPTCHA in development mode
    if (!import.meta.env.PROD) {
      return;
    }
    
    const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
    if (siteKey && !document.querySelector('script[src*="recaptcha"]')) {
      const script = document.createElement('script');
      script.src = `https://www.google.com/recaptcha/api.js?render=${siteKey}`;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  }, []);

  // Step 1: Send credentials and request OTP (TanStack Query v5 compatible)
  const credentialsMutation = useMutation({
    mutationFn: async ({ username, password, phoneNumber, recaptchaToken }: { username: string; password: string; phoneNumber: string; recaptchaToken?: string }) => {
      const response = await apiRequest("POST", "/api/auth/send-admin-otp", { username, password, phoneNumber, recaptchaToken });
      return response.json();
    }
  });

  // Step 2: Verify OTP and complete login (TanStack Query v5 compatible)
  const otpMutation = useMutation({
    mutationFn: async ({ username, phoneNumber, otpCode }: { username: string; phoneNumber: string; otpCode: string }) => {
      const response = await apiRequest("POST", "/api/auth/verify-admin-otp", { username, phoneNumber, otpCode });
      return response.json();
    }
  });

  // Handle credentials mutation results with TanStack Query v5 pattern
  useEffect(() => {
    if (credentialsMutation.isSuccess && credentialsMutation.data) {
      const data = credentialsMutation.data;
      if (data.success) {
        // Check if dev mode bypassed OTP entirely
        if (data.devModeBypass) {
          // Force refresh auth status so admin panel sees the fresh session
          queryClient.invalidateQueries({ queryKey: ["/api/auth/status"] });
          setLocation("/adminsw");
        } else {
          setStep(2);
          setError("");
        }
      } else {
        setError(data.message || "Authentication failed");
      }
    } else if (credentialsMutation.isError) {
      setError(credentialsMutation.error?.message || "Authentication failed");
    }
  }, [credentialsMutation.isSuccess, credentialsMutation.isError, credentialsMutation.data, credentialsMutation.error, setLocation]);

  // Handle OTP mutation results with TanStack Query v5 pattern
  useEffect(() => {
    if (otpMutation.isSuccess && otpMutation.data) {
      const data = otpMutation.data;
      if (data.success) {
        // Force refresh auth status so admin panel sees the fresh session
        queryClient.invalidateQueries({ queryKey: ["/api/auth/status"] });
        setLocation("/adminsw");
      } else {
        setError(data.message || "OTP verification failed");
      }
    } else if (otpMutation.isError) {
      setError(otpMutation.error?.message || "OTP verification failed");
    }
  }, [otpMutation.isSuccess, otpMutation.isError, otpMutation.data, otpMutation.error, setLocation]);

  const handleCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    
    if (!username.trim()) {
      setError("Username is required");
      return;
    }
    
    if (!password.trim()) {
      setError("Password is required");
      return;
    }

    // Phone number is hardcoded for admin
    
    // Execute reCAPTCHA first, then submit
    if ((window as any).grecaptcha) {
      (window as any).grecaptcha.ready(() => {
        (window as any).grecaptcha.execute(import.meta.env.VITE_RECAPTCHA_SITE_KEY, {action: 'admin_login'})
          .then((token: string) => {
            credentialsMutation.mutate({ 
              username, 
              password, 
              phoneNumber,
              recaptchaToken: token 
            });
          })
          .catch((error: any) => {
            console.error('reCAPTCHA execution failed:', error);
            setError("Security verification failed. Please refresh the page and try again.");
          });
      });
    } else {
      // In production, require reCAPTCHA unless in dev mode
      if (import.meta.env.PROD && import.meta.env.VITE_RECAPTCHA_SITE_KEY) {
        setError("Security verification not available. Please refresh the page and try again.");
        return;
      }
      // Development mode: proceed without reCAPTCHA
      credentialsMutation.mutate({ username, password, phoneNumber });
    }
  };

  const handleOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    
    if (!otp || otp.length !== 6) {
      setError("Please enter the 6-digit verification code");
      return;
    }
    
    otpMutation.mutate({ username, phoneNumber, otpCode: otp });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Admin Panel</CardTitle>
          <CardDescription>
            Sign in
          </CardDescription>
        </CardHeader>
        <CardContent>
          {step === 1 ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  disabled={credentialsMutation.isPending}
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  disabled={credentialsMutation.isPending}
                />
              </div>


              
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              
              <Button 
                type="submit" 
                className="w-full"
                disabled={credentialsMutation.isPending}
              >
                {credentialsMutation.isPending ? "Sending Code..." : "Send Verification Code"}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <OTPInput 
                phoneNumber={phoneNumber}
                onVerify={(otpCode) => otpMutation.mutate({ username, phoneNumber, otpCode })}
                onBack={() => {
                  setStep(1);
                  setError("");
                }}
                isLoading={otpMutation.isPending}
                title="Admin Verification"
                description="Enter the 6-digit code sent to your phone"
              />
              
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}