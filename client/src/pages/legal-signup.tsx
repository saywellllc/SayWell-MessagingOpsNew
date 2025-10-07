import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation } from 'wouter';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';
import logoPath from "@assets/SayWell_Square_Slogan_Transparent.png";
import OTPInput from '@/components/OTPInput';

const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'
];

interface LawyerFormData {
  name: string;
  city: string;
  state: string;
  cellPhone: string;
  alternatePhone: string;
  acknowledgeOtp: boolean;
}

export default function LegalSignup() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [step, setStep] = useState<'form' | 'otp'>('form');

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

  const [formData, setFormData] = useState<LawyerFormData>({
    name: '',
    city: '',
    state: '',
    cellPhone: '',
    alternatePhone: '',
    acknowledgeOtp: false
  });

  const createAccountMutation = useMutation({
    mutationFn: async (data: LawyerFormData) => {
      const response = await apiRequest('POST', '/api/legal/signup', data);
      return response.json();
    },
    onSuccess: () => {
      setStep('otp');
      toast({
        title: "Verification Code Sent",
        description: "Please check your phone for the verification code to confirm your account.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Registration Failed",
        description: error.message || "Failed to create account. Please try again.",
        variant: "destructive",
      });
    },
  });

  const verifyOtpMutation = useMutation({
    mutationFn: async (otp: string) => {
      // Use the normalized phone number for verification
      const cleanCellPhone = formData.cellPhone.replace(/\D/g, '');
      const response = await apiRequest('POST', '/api/legal/signup/verify', { 
        phoneNumber: `+1${cleanCellPhone}`,
        otpCode: otp 
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        toast({
          title: "Account Created Successfully",
          description: "Your legal partner account has been created. You can now log in.",
        });
        setLocation('/legal/login');
      }
    },
    onError: (error: any) => {
      toast({
        title: "Verification Failed",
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

  const handlePhoneChange = (field: 'cellPhone' | 'alternatePhone') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhoneNumber(e.target.value);
    setFormData(prev => ({ ...prev, [field]: formatted }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate required fields
    if (!formData.name || !formData.city || !formData.state || !formData.cellPhone) {
      toast({
        title: "Missing Information",
        description: "Please fill in all required fields.",
        variant: "destructive",
      });
      return;
    }

    // Validate OTP acknowledgment
    if (!formData.acknowledgeOtp) {
      toast({
        title: "Acknowledgment Required",
        description: "Please acknowledge that OTP verification is required for account creation and login.",
        variant: "destructive",
      });
      return;
    }

    const cleanCellPhone = formData.cellPhone.replace(/\D/g, '');
    if (cleanCellPhone.length !== 10) {
      toast({
        title: "Invalid Phone Number",
        description: "Please enter a valid 10-digit cell phone number.",
        variant: "destructive",
      });
      return;
    }

    const cleanAlternatePhone = formData.alternatePhone ? formData.alternatePhone.replace(/\D/g, '') : '';
    if (cleanAlternatePhone && cleanAlternatePhone.length !== 10) {
      toast({
        title: "Invalid Office Phone",
        description: "Please enter a valid 10-digit office phone number or leave it blank.",
        variant: "destructive",
      });
      return;
    }

    // Submit with cleaned phone numbers
    const apiPhoneNumber = `+1${cleanCellPhone}`;
    
    // Always call createAccountMutation to store signup data in session
    // In dev mode with dev phone, the backend will handle the bypass
    createAccountMutation.mutate({
      ...formData,
      cellPhone: apiPhoneNumber,
      alternatePhone: cleanAlternatePhone ? `+1${cleanAlternatePhone}` : ''
    });
  };

  const handleVerifyOtp = (otpCode: string) => {
    verifyOtpMutation.mutate(otpCode);
  };

  const handleBackToForm = () => {
    setStep('form');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-white p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-4">
          <div className="flex justify-center">
            <img src={logoPath} alt="SayWell" className="h-40 w-auto" />
          </div>
          <div>
            <CardTitle className="text-2xl font-bold text-blue-900">Legal Partner Signup</CardTitle>
            <CardDescription>
              Create your account to access client message history
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {step === 'form' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="name">Full Name *</Label>
                <Input
                  id="name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="John Smith, Esq."
                  required
                />
              </div>

              <div>
                <Label htmlFor="city">City *</Label>
                <Input
                  id="city"
                  type="text"
                  value={formData.city}
                  onChange={(e) => setFormData(prev => ({ ...prev, city: e.target.value }))}
                  placeholder="Atlanta"
                  required
                />
              </div>

              <div>
                <Label htmlFor="state">State *</Label>
                <Select value={formData.state} onValueChange={(value) => setFormData(prev => ({ ...prev, state: value }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectContent>
                    {US_STATES.map((state) => (
                      <SelectItem key={state} value={state}>
                        {state}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="cellPhone">Cell Phone *</Label>
                <Input
                  id="cellPhone"
                  type="tel"
                  value={formData.cellPhone}
                  onChange={handlePhoneChange('cellPhone')}
                  placeholder="555-123-4567"
                  maxLength={12}
                  required
                />
                <p className="text-sm text-gray-600 mt-1">
                  This will be used for OTP login verification
                </p>
              </div>

              <div>
                <Label htmlFor="alternatePhone">Office Phone (Optional)</Label>
                <Input
                  id="alternatePhone"
                  type="tel"
                  value={formData.alternatePhone}
                  onChange={handlePhoneChange('alternatePhone')}
                  placeholder="555-987-6543"
                  maxLength={12}
                />
              </div>

              <div className="flex items-start space-x-3 p-4 bg-blue-50 rounded-lg border border-blue-200">
                <Checkbox
                  id="acknowledgeOtp"
                  checked={formData.acknowledgeOtp}
                  onCheckedChange={(checked) => 
                    setFormData(prev => ({ ...prev, acknowledgeOtp: checked === true }))
                  }
                />
                <div className="flex-1">
                  <Label 
                    htmlFor="acknowledgeOtp" 
                    className="text-sm font-medium text-blue-900 cursor-pointer"
                  >
                    I understand that account creation and login requires OTP verification
                  </Label>
                  <p className="text-xs text-blue-700 mt-1">
                    You will receive text messages with verification codes for secure access to your account.
                  </p>
                </div>
              </div>

              <Button 
                type="submit" 
                className="w-full"
                disabled={createAccountMutation.isPending || !formData.acknowledgeOtp}
              >
                {createAccountMutation.isPending ? 'Creating Account...' : 'Create Account'}
              </Button>
            </form>
          ) : (
            <OTPInput
              phoneNumber={formData.cellPhone}
              onVerify={handleVerifyOtp}
              onBack={handleBackToForm}
              isLoading={verifyOtpMutation.isPending}
              onResendOtp={() => {
                // Re-trigger the signup process to resend OTP
                const cleanCellPhone = formData.cellPhone.replace(/\D/g, '');
                createAccountMutation.mutate({
                  ...formData,
                  cellPhone: `+1${cleanCellPhone}`,
                  alternatePhone: formData.alternatePhone ? `+1${formData.alternatePhone.replace(/\D/g, '')}` : ''
                });
              }}
              isResending={createAccountMutation.isPending}
              expirationMinutes={3}
              title="Verification Code"
              description="Enter the 6-digit code sent to complete your registration"
            />
          )}
          
          <div className="text-center border-t pt-4">
            <p className="text-sm text-gray-600 mb-2">
              Already have an account?
            </p>
            <Link href="/legal/login">
              <Button variant="link" className="text-blue-600 p-0">
                Login Here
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