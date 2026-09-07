import { createContext, useState, useContext, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { ticketWindowStore } from '@/lib/ticketWindowStore';
import { recordWindowStore } from '@/lib/recordWindowStore';

const AuthContext = createContext();
const DEFAULT_SECURITY_POLICY = {
  session_timeout_minutes: 60,
  idle_logout_minutes: 30,
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState(null);
  const [securityPolicy, setSecurityPolicy] = useState(DEFAULT_SECURITY_POLICY);
  const inactivityTimerRef = useRef(null);
  const sessionTimerRef = useRef(null);

  useEffect(() => {
    checkAppState();
  }, []);

  // Idle auto-logout — uses idle_logout_minutes from security policy (0 = disabled)
  useEffect(() => {
    if (!isAuthenticated) return;

    const idleMins = securityPolicy.idle_logout_minutes;
    if (!idleMins || idleMins <= 0) return;

    const idleTimeout = idleMins * 60 * 1000;

    const resetTimer = () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = setTimeout(() => {
        logout();
      }, idleTimeout);
    };

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach(event => window.addEventListener(event, resetTimer));

    resetTimer();

    return () => {
      events.forEach(event => window.removeEventListener(event, resetTimer));
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [isAuthenticated, securityPolicy]);

  // Absolute session timeout — uses session_timeout_minutes from security policy (0 = no cap)
  useEffect(() => {
    if (!isAuthenticated) return;

    const sessionMins = securityPolicy.session_timeout_minutes;
    if (!sessionMins || sessionMins <= 0) return;

    if (sessionTimerRef.current) clearTimeout(sessionTimerRef.current);
    sessionTimerRef.current = setTimeout(() => {
      logout();
    }, sessionMins * 60 * 1000);

    return () => {
      if (sessionTimerRef.current) clearTimeout(sessionTimerRef.current);
    };
  }, [isAuthenticated, securityPolicy]);

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      
      try {
        const headers = { 'X-App-Id': appParams.appId };
        if (appParams.token) headers['Authorization'] = `Bearer ${appParams.token}`;
        const resp = await fetch(`/api/apps/public/prod/public-settings/by-id/${appParams.appId}`, { headers });
        const publicSettings = resp.ok ? await resp.json() : null;
        if (!resp.ok) {
          const errData = publicSettings;
          const reason = errData?.extra_data?.reason;
          if (reason === 'user_not_registered') {
            setAuthError({ type: 'user_not_registered', message: 'User not registered for this app' });
          } else {
            // 403, auth_required, unknown — all treated as "must log in"
            setAuthError({ type: 'auth_required', message: 'Authentication required' });
          }
          setIsLoadingPublicSettings(false);
          setIsLoadingAuth(false);
          return;
        }
        setAppPublicSettings(publicSettings);
        
        await checkUserAuth();
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed:', appError);
        setAuthError({ type: 'auth_required', message: 'Authentication required' });
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      console.error('Unexpected error:', error);
      setAuthError({ type: 'auth_required', message: 'Authentication required' });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      setIsLoadingAuth(true);
      const currentUser = await base44.auth.me();
      setUser(currentUser);
      setIsAuthenticated(true);
      setIsLoadingAuth(false);
      // Persist user ID so stores can key localStorage correctly, then rehydrate
      try { localStorage.setItem('base44_current_user', JSON.stringify({ id: currentUser?.id })); } catch {}
      ticketWindowStore.rehydrate();
      recordWindowStore.rehydrate();
      // Load security policy for session/idle timeout enforcement
      try {
        const policyRows = await base44.entities.AppSetting.filter({ key: "security_policy" });
        if (policyRows[0]) {
          const parsed = JSON.parse(policyRows[0].value);
          setSecurityPolicy(prev => ({ ...prev, ...parsed }));
        }
      } catch {}
      // Fetch and store current IP for last-login display
      try {
        const ipRes = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(4000) });
        if (ipRes.ok) {
          const { ip } = await ipRes.json();
          const storageKey = `last_login_ip_${currentUser?.id || 'user'}`;
          const prev = localStorage.getItem(storageKey);
          localStorage.setItem(storageKey, ip);
          // Store previous IP so AppLayout can show it as a toast
          if (prev) {
            localStorage.setItem(`${storageKey}_prev`, prev);
          }
        }
      } catch {}
    } catch (error) {
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      setAuthError({ type: 'auth_required', message: 'Authentication required' });
    }
  };

  const logout = () => {
    setUser(null);
    setIsAuthenticated(false);
    base44.auth.redirectToLogin();
  };

  const navigateToLogin = () => {
    base44.auth.redirectToLogin();
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      logout,
      navigateToLogin,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};