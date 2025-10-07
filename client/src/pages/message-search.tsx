import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";
import MessageHistory from '@/components/MessageHistory';
import { phoneFormatToDisplay } from '@shared/phoneUtils';

interface PhoneNumber {
  phone: string;
  displayName: string;
  relationshipId: number;
}

export default function MessageSearchPage() {
  const { toast } = useToast();
  const [location, setLocation] = useLocation();
  
  // State management
  const [selectedPhone, setSelectedPhone] = useState<string>("");
  const [open, setOpen] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Fetch available phone numbers
  const { data: phoneNumbers = [], isLoading: phonesLoading } = useQuery<PhoneNumber[]>({
    queryKey: ['/api/admin/message-search/phones'],
    retry: false,
  });

  const filteredPhones = phoneNumbers.filter(phone => 
    phone.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    phone.phone.includes(searchTerm)
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4 mb-6">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLocation('/adminsw')}
            className="flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Admin
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Message Search
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Search through message history for any phone number
            </p>
          </div>
        </div>

        {/* Phone Selection */}
        <Card>
          <CardHeader>
            <CardTitle>Select Phone Number</CardTitle>
            <CardDescription>Search and select a phone number to view messages</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="phoneSelect">Phone Number:</Label>
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className="w-full justify-between"
                    disabled={phonesLoading}
                  >
                    {selectedPhone
                      ? phoneNumbers.find((phone) => phone.phone === selectedPhone)?.displayName
                      : phonesLoading ? "Loading..." : "Search or select a phone number..."}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0">
                  <Command>
                    <CommandInput 
                      placeholder="Search phone numbers..." 
                      value={searchTerm}
                      onValueChange={setSearchTerm}
                    />
                    <CommandList>
                      <CommandEmpty>No phone number found.</CommandEmpty>
                      <CommandGroup>
                        {filteredPhones.map((phone) => (
                          <CommandItem
                            key={`${phone.phone}-${phone.relationshipId}`}
                            value={phone.phone}
                            onSelect={(currentValue) => {
                              setSelectedPhone(currentValue === selectedPhone ? "" : currentValue);
                              setOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedPhone === phone.phone ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {phone.displayName}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {selectedPhone && (
              <div className="p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg">
                <p className="text-sm text-blue-800 dark:text-blue-200">
                  Selected: <span className="font-mono">{phoneFormatToDisplay(selectedPhone)}</span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Message History */}
        {selectedPhone && (
          <MessageHistory
            userPhone={selectedPhone}
            title={`Messages for ${phoneFormatToDisplay(selectedPhone)}`}
            description="Search and analyze message history with advanced filtering and AI capabilities"
            enableAISearch={true}
            enableKeywordSearch={true}
            enablePDFExport={true}
            className="w-full"
          />
        )}

        {!selectedPhone && (
          <Card>
            <CardContent className="text-center py-12">
              <p className="text-gray-500 dark:text-gray-400">
                Select a phone number above to view message history
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}