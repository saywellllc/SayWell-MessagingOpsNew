import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AdminProtectedRoute } from "@/components/AdminProtectedRoute";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import LoginPage from "@/pages/admin-login";
import AdminPage from "@/pages/admin";
import AdminTopics from "@/pages/admin-topics";
import SMSSimulator from "@/pages/sms-simulator";
import MessageSearchPage from "@/pages/message-search";
import ArchitecturePage from "@/pages/architecture";
import UserLogin from "@/pages/user-login";
import UserMenu from "@/pages/user-menu";
import UserMessages from "@/pages/user-messages";
import UserSettings from "@/pages/user-settings";
import LegalLogin from "@/pages/legal-login";
import LegalSignup from "@/pages/legal-signup";
import LegalDashboard from "@/pages/legal-dashboard";
import NotFound from "@/pages/not-found";

function Router() {
  const { isAuthenticated, isLoading } = useAdminAuth();
  const [location] = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  // Detect subdomain and redirect to legal login if on legal.justsaywell.com
  const hostname = window.location.hostname;
  const isLegalSubdomain = hostname === 'legal.justsaywell.com' || hostname.startsWith('legal.');
  
  // If on legal subdomain and at root, redirect to legal login
  if (isLegalSubdomain && location === '/') {
    window.location.href = '/legal/login';
  }

  return (
    <Switch>
      {/* Default to user login, admin at /adminsw */}
      <Route path="/" component={UserLogin} />

      <Route path="/adminsw" component={isAuthenticated ? AdminPage : LoginPage} />
      <Route path="/adminsw/topics">
        <AdminProtectedRoute>
          <AdminTopics />
        </AdminProtectedRoute>
      </Route>
      <Route path="/adminsw/sms-simulator">
        <AdminProtectedRoute>
          <SMSSimulator />
        </AdminProtectedRoute>
      </Route>
      <Route path="/adminsw/message-search">
        <AdminProtectedRoute>
          <MessageSearchPage />
        </AdminProtectedRoute>
      </Route>
      <Route path="/adminsw/architecture">
        <AdminProtectedRoute>
          <ArchitecturePage />
        </AdminProtectedRoute>
      </Route>
      
      {/* User Portal Routes - No admin protection required */}
      <Route path="/user/login" component={UserLogin} />
      <Route path="/user/menu" component={UserMenu} />
      <Route path="/user/messages" component={UserMessages} />
      <Route path="/user/settings" component={UserSettings} />
      
      {/* Legal Partner Routes */}
      <Route path="/legal/login" component={LegalLogin} />
      <Route path="/legal/signup" component={LegalSignup} />
      <Route path="/legal/dashboard" component={LegalDashboard} />
      
      {/* Fallback to 404 */}
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
