import { Spin } from 'antd';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';

/** 未初始化时强制进入 /setup；已初始化时 /setup 重定向到 /login */
export function SetupGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { data, isLoading, isError } = useSetupControllerGetStatus();

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <Spin size="large" />
      </div>
    );
  }

  if (isError || !data) {
    return <>{children}</>;
  }

  const { initialized } = data.data;

  if (!initialized && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }
  if (initialized && location.pathname === '/setup') {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}
