import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Clock } from "lucide-react";

interface OTPInputProps {
  phoneNumber: string;
  onVerify: (otpCode: string) => void;
  onBack?: () => void;
  isLoading?: boolean;
  onResendOtp?: () => void;
  isResending?: boolean;
  expirationMinutes?: number;
  title?: string;
  description?: string;
  showBackButton?: boolean;
}

export default function OTPInput({
  phoneNumber,
  onVerify,
  onBack,
  isLoading = false,
  onResendOtp,
  isResending = false,
  expirationMinutes = 3,
  title = "Verification Code",
  description,
  showBackButton = true,
}: OTPInputProps) {
  const [otpCode, setOtpCode] = useState('');
  const [countdown, setCountdown] = useState(expirationMinutes * 60); // Convert minutes to seconds
  const [isExpired, setIsExpired] = useState(false);

  // Countdown timer effect
  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      setIsExpired(true);
    }
  }, [countdown]);

  // Reset countdown when component mounts or when resending
  useEffect(() => {
    setCountdown(expirationMinutes * 60);
    setIsExpired(false);
    setOtpCode('');
  }, [expirationMinutes]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim() || isExpired) return;
    onVerify(otpCode.trim());
  };

  const handleOtpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setOtpCode(value);
  };

  const handleResend = () => {
    if (onResendOtp && !isResending) {
      setCountdown(expirationMinutes * 60);
      setIsExpired(false);
      setOtpCode('');
      onResendOtp();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Code sent notification */}
      <Alert className={isExpired ? "border-red-200 bg-red-50" : "border-blue-200 bg-blue-50"}>
        <Clock className={`h-4 w-4 ${isExpired ? "text-red-600" : "text-blue-600"}`} />
        <AlertDescription className={isExpired ? "text-red-800" : "text-blue-800"}>
          <div className="font-medium">Code sent to {phoneNumber}</div>
          {!isExpired && countdown > 0 && (
            <div className="text-sm mt-1 font-mono font-semibold">
              Expires in {formatTime(countdown)}
            </div>
          )}
          {isExpired && (
            <div className="text-sm mt-1">
              Verification code has expired
            </div>
          )}
        </AlertDescription>
      </Alert>

      {/* OTP Input */}
      <div>
        <Label htmlFor="otp" className="text-base font-semibold">
          {title}
        </Label>
        <Input
          id="otp"
          type="text"
          placeholder="123456"
          value={otpCode}
          onChange={handleOtpChange}
          disabled={isLoading || isExpired}
          maxLength={6}
          autoFocus
          className="text-center text-xl tracking-widest font-mono mt-2 py-3"
          autoComplete="one-time-code"
        />
        {description && (
          <p className="text-sm text-gray-600 mt-1">
            {description}
          </p>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col space-y-2">
        {/* Verify Button */}
        <Button 
          type="submit" 
          className="w-full"
          disabled={isLoading || isExpired || otpCode.length !== 6}
        >
          {isLoading ? 'Verifying...' : 'Verify Code'}
        </Button>

        {/* Resend Button (only show if expired and resend function provided) */}
        {isExpired && onResendOtp && (
          <Button 
            type="button" 
            variant="outline"
            onClick={handleResend}
            disabled={isResending}
            className="w-full"
          >
            {isResending ? 'Sending...' : 'Send New Code'}
          </Button>
        )}

        {/* Back Button */}
        {showBackButton && onBack && (
          <Button 
            type="button" 
            variant="ghost"
            onClick={onBack}
            disabled={isLoading || isResending}
            className="w-full"
          >
            Back
          </Button>
        )}
      </div>

      {/* Expired message */}
      {isExpired && (
        <Alert className="border-red-200 bg-red-50">
          <AlertDescription className="text-red-800">
            Verification code has expired. 
            {onResendOtp ? " Please request a new code." : " Please go back and request a new code."}
          </AlertDescription>
        </Alert>
      )}
    </form>
  );
}