import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';
import { renderWithProviders } from '../test/utils';

describe('LoginPage integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('登录失败后按钮立即退出 loading 状态', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ message: '手机号或密码错误' }),
      headers: new Headers(),
    } as unknown as Response);

    renderWithProviders(<LoginPage />);

    await userEvent.type(screen.getByLabelText('手机号'), '13800000000');
    await userEvent.type(screen.getByLabelText('密码'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    await screen.findByText('手机号或密码错误');

    const button = screen.getByRole('button', { name: /登\s*录/ });
    await waitFor(() => expect(button).not.toHaveClass('ant-btn-loading'), {
      timeout: 300,
    });
  });
});
