import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAppSelector } from '../../hooks/useAppStore';
import { FullPageSpinner } from '../../components/ui/FullPageSpinner';

export const REDIRECT_AFTER_LOGIN_KEY = 'simca-redirect-after-login';
// Set by an explicit logout so the page being left is NOT captured as the
// post-login redirect — otherwise the next user to log in lands on the
// previous user's page. Consumed once on the resulting unauthenticated render.
export const LOGGING_OUT_KEY = 'simca-logging-out';

interface RequireAuthProps {
  loginPath: string;
}

export function RequireAuth({ loginPath }: RequireAuthProps) {
  const location = useLocation();
  const { isAuthenticated, isLoading } = useAppSelector((state) => state.auth);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      // Explicit logout in progress → don't capture the page we're leaving
      // (it would become a different user's post-login landing page).
      if (sessionStorage.getItem(LOGGING_OUT_KEY)) {
        sessionStorage.removeItem(LOGGING_OUT_KEY);
        sessionStorage.removeItem(REDIRECT_AFTER_LOGIN_KEY);
        return;
      }
      const path = `${location.pathname}${location.search}`;
      // Skip noise paths so the redirect target is meaningful
      if (path !== '/' && !path.includes('/login')) {
        sessionStorage.setItem(REDIRECT_AFTER_LOGIN_KEY, path);
      }
    }
  }, [isLoading, isAuthenticated, location.pathname, location.search]);

  if (isLoading) {
    return <FullPageSpinner />;
  }

  if (!isAuthenticated) {
    return <Navigate to={loginPath} replace state={{ from: location }} />;
  }

  return <Outlet />;
}
