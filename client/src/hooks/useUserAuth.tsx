import { useQuery } from "@tanstack/react-query";

export function useUserAuth() {
  const { data: authStatus, isLoading } = useQuery({
    queryKey: ["/api/user/auth/status"],
    retry: false,
  });

  return {
    isAuthenticated: (authStatus as any)?.authenticated || false,
    isLoading,
    phoneNumber: (authStatus as any)?.phoneNumber || null,
  };
}