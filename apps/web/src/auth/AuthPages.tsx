import { Navigate, useLocation } from 'react-router-dom';
import { Button, ErrorBlock } from 'antd-mobile';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { PageLoading } from './AuthContext';

export function SetupGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data, isLoading, isError, isFetching, refetch } =
    useSetupControllerGetStatus();
  if (isLoading) return <PageLoading />;
  if (isError || !data)
    return (
      <main className="auth-page">
        <section className="auth-card">
          <ErrorBlock
            status="default"
            title="暂时无法确认系统状态"
            description="请确认 API 服务已启动，然后重试"
          >
            <Button
              color="primary"
              loading={isFetching}
              onClick={() => void refetch()}
            >
              重试
            </Button>
          </ErrorBlock>
        </section>
      </main>
    );
  if (!data.data.initialized && location.pathname !== '/setup')
    return <Navigate to="/setup" replace />;
  if (data.data.initialized && location.pathname === '/setup')
    return <Navigate to="/login" replace />;
  return children;
}
