import { act, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import type { InitialEntry } from 'react-router-dom';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';

/** 页面测试统一 Provider 栈：QueryClient + antd App 上下文 + 路由 + 登录态 */
export function renderWithProviders(
  ui: ReactElement,
  { route = '/' }: { route?: InitialEntry } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={zhCN} button={{ autoInsertSpace: false }}>
        <AntdApp>
          <MemoryRouter initialEntries={[route]}>
            <AuthProvider>{ui}</AuthProvider>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>,
  );
}

/** orval query hook 的 mock：返回 { data: { data: result }, ... } */
export function createQueryMock<T>(result: T) {
  const refetch = vi.fn();
  const hook = vi.fn(() => ({
    data: { data: result },
    isLoading: false,
    isSuccess: true,
    refetch,
  }));
  return { hook, refetch };
}

interface MutationOptions<TData> {
  mutation?: {
    onSuccess?: (data: TData, variables: unknown) => void;
    onError?: (error: unknown) => void;
  };
}

/** orval mutation hook 的 mock：捕获 onSuccess/onError 供测试手动触发 */
export function createMutationMock<TData = unknown>() {
  let onSuccess: ((data: TData, variables: unknown) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const mutate = vi.fn();
  const hook = vi.fn((options?: MutationOptions<TData>) => {
    onSuccess = options?.mutation?.onSuccess;
    onError = options?.mutation?.onError;
    return { mutate, isPending: false };
  });
  return {
    hook,
    mutate,
    triggerSuccess: (data: TData) =>
      act(() => {
        onSuccess?.(data, undefined);
      }),
    triggerError: (error: unknown) =>
      act(() => {
        onError?.(error);
      }),
  };
}

/**
 * 把 mock 实现挂到 orval 生成的 hook 上。
 * mock 返回的精简对象与完整 UseQueryResult/UseMutationResult 类型不兼容，
 * 这里以宽松函数签名统一承接（never 参数对任何 hook 签名逆变兼容）。
 */
export function mockHook(
  hook: (...args: never[]) => unknown,
  impl: (...args: never[]) => unknown,
) {
  vi.mocked(hook).mockImplementation(impl);
}
