import { useQuery } from "@tanstack/react-query";

export function useAdminAuth() {
  const { data: authStatus, isLoading } = useQuery({
    queryKey: ["/api/auth/status"],
    retry: false,
  });

  return {
    isAuthenticated: (authStatus as any)?.authenticated || false,
    isLoading,
  };
}