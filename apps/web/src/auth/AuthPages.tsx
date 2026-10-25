import { Navigate, useLocation } from 'react-router-dom';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { PageLoading } from './AuthContext';

export function SetupGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data, isLoading, isError } = useSetupControllerGetStatus();
  if (isLoading) return <PageLoading />;
  if (isError || !data) return children;
  if (!data.data.initialized && location.pathname !== '/setup')
    return <Navigate to="/setup" replace />;
  if (data.data.initialized && location.pathname === '/setup')
    return <Navigate to="/login" replace />;
  return children;
}
