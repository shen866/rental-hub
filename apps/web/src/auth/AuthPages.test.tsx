import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SetupGate } from './AuthPages';

const { getStatus } = vi.hoisted(() => ({ getStatus: vi.fn() }));

vi.mock('@rental-hub/api-client', () => ({
  useSetupControllerGetStatus: () => getStatus(),
}));

function renderGate() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <SetupGate>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<h1>登录页</h1>} />
          <Route path="/setup" element={<h1>初始化页</h1>} />
        </Routes>
      </SetupGate>
    </MemoryRouter>,
  );
}

describe('SetupGate', () => {
  beforeEach(() => {
    getStatus.mockReturnValue({
      data: {
        data: {
          initialized: false,
          setupRequired: true,
          setupTokenRequired: false,
        },
      },
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    });
  });

  it('初始化状态查询失败时不放行到登录页', () => {
    getStatus.mockReturnValue({
      isLoading: false,
      isError: true,
      isFetching: false,
      refetch: vi.fn(),
    });

    renderGate();

    expect(screen.getByText('暂时无法确认系统状态')).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: '登录页' }),
    ).not.toBeInTheDocument();
  });

  it('初始化状态查询失败后可以手动重试', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    getStatus.mockReturnValue({
      isLoading: false,
      isError: true,
      isFetching: false,
      refetch,
    });

    renderGate();
    await user.click(screen.getByRole('button', { name: '重试' }));

    expect(refetch).toHaveBeenCalledOnce();
  });
});
