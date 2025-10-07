import { useEffect } from 'react';

export default function ArchitecturePage() {
  useEffect(() => {
    // Redirect to the static HTML file
    window.location.href = '/static/architecture-diagram.html';
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
        <p className="text-muted-foreground">Loading architecture diagram...</p>
      </div>
    </div>
  );
}