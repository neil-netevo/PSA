import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

export default function AuthGuard({ children }) {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    base44.auth.isAuthenticated().then(ok => {
      if (ok) {
        setAuthed(true);
        setChecking(false);
      } else {
        base44.auth.redirectToLogin();
      }
    });
  }, []);

  if (checking || !authed) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }

  return children;
}