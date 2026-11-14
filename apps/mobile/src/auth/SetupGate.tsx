import { SpinLoading } from 'antd-mobile';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';

/** 首次初始化前进入设置向导，初始化后禁止重复初始化。 */
export default function SetupGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const status = useSetupControllerGetStatus();
  if (status.isLoading) {
    return (
      <div className="async-state">
        <SpinLoading />
      </div>
    );
  }
  if (status.isError || !status.data) return children;
  if (!status.data.data.initialized && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }
  if (status.data.data.initialized && location.pathname === '/setup') {
    return <Navigate to="/login" replace />;
  }
  return children;
}
