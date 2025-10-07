/**
 * Shared phone number utilities for consistent formatting across frontend and backend
 */

/**
 * Converts user input to normalized E.164 format for storage
 * This should be used when processing phone numbers from forms/inputs before storage.
 * 
 * @param phoneNumber - Phone number from user input (any format)
 * @returns Normalized phone number in +1XXXXXXXXXX format, or empty string if invalid
 * 
 * @example
 * phoneFormatToStore("(360) 510-0000") // "+13605100000"
 * phoneFormatToStore("360-510-0000") // "+13605100000"
 * phoneFormatToStore("13605100000") // "+13605100000"
 * phoneFormatToStore("TALKBACK") // "TALKBACK" (system value)
 */
export function phoneFormatToStore(phoneNumber: string): string {
  if (!phoneNumber || typeof phoneNumber !== 'string') {
    return '';
  }

  // Handle special system values
  if (phoneNumber === 'TALKBACK' || phoneNumber === 'SYSTEM_WELCOME') {
    return phoneNumber;
  }

  // Remove all non-digit characters
  const digitsOnly = phoneNumber.replace(/\D/g, '');
  
  // Handle different US phone number formats
  if (digitsOnly.length === 10) {
    // 10 digits: assume US number, add +1
    return `+1${digitsOnly}`;
  } else if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) {
    // 11 digits starting with 1: add + prefix
    return `+${digitsOnly}`;
  } else if (digitsOnly.length === 11 && !digitsOnly.startsWith('1')) {
    // 11 digits not starting with 1: invalid US number
    console.warn(`Invalid phone number format: ${phoneNumber} - 11 digits should start with 1 for US numbers`);
    return '';
  } else if (digitsOnly.length < 10 || digitsOnly.length > 15) {
    // Too short or too long
    console.warn(`Invalid phone number length: ${phoneNumber} - should be 10-15 digits`);
    return '';
  }
  
  // For international numbers (12-15 digits), add + if not present
  if (phoneNumber.startsWith('+')) {
    return `+${digitsOnly}`;
  } else {
    return `+${digitsOnly}`;
  }
}

/**
 * Formats a normalized phone number (+1XXXXXXXXXX) for user display
 * This should be used when showing phone numbers to users in UI or exports.
 */
export function phoneFormatToDisplay(phoneNumber: string): string {
  if (!phoneNumber || typeof phoneNumber !== 'string') {
    return phoneNumber;
  }

  // Handle special system values
  if (phoneNumber === 'TALKBACK' || phoneNumber === 'SYSTEM_WELCOME') {
    return phoneNumber;
  }

  // Check if it's a US number (+1 followed by 10 digits)
  const usPhoneRegex = /^\+1(\d{10})$/;
  const match = phoneNumber.match(usPhoneRegex);
  
  if (match) {
    const digits = match[1];
    const areaCode = digits.substring(0, 3);
    const exchange = digits.substring(3, 6);
    const number = digits.substring(6, 10);
    
    return `${areaCode}-${exchange}-${number}`;
  }
  
  // Non-US number or invalid format - return as-is
  return phoneNumber;
}

