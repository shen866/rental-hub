import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { directBackFallback } from '../lib/navigation';

export function useBackNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  return useCallback(() => {
    const historyIndex = (window.history.state as { idx?: number } | null)?.idx;
    if (historyIndex && historyIndex > 0) {
      void navigate(-1);
      return;
    }
    void navigate(directBackFallback(location.pathname), { replace: true });
  }, [location.pathname, navigate]);
}
