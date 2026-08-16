import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import { getAuthControllerRegisterUrl } from '@rental-hub/api-client';

const queryClient = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/"
              element={
                <main style={{ padding: 24 }}>
                  <h1>rental-hub 全栈骨架</h1>
                  <p>
                    后端 <code>apps/api</code> · 前端 <code>apps/web</code> ·
                    接口契约 <code>packages/api-client</code>
                  </p>
                  <p>
                    生成客户端已可用，注册接口：
                    <code>{getAuthControllerRegisterUrl()}</code>
                  </p>
                </main>
              }
            />
          </Routes>
        </BrowserRouter>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
