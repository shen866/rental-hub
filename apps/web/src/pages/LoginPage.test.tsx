import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAuthControllerLogin } from '@rental-hub/api-client';
import { Route, Routes } from 'react-router-dom';
import {
  createMutationMock,
  mockHook,
  renderWithProviders,
} from '../test/utils';
import LoginPage from './LoginPage';

const loginMock = createMutationMock<{
  data: { accessToken: string; user: unknown };
}>();

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return { ...actual, useAuthControllerLogin: vi.fn() };
});

function renderLoginPage(route = '/login') {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/bills" element={<div>账单页探测</div>} />
      <Route path="/" element={<div>首页探测</div>} />
    </Routes>,
    { route },
  );
}

async function fillAndSubmit(phone: string, password: string) {
  await userEvent.type(screen.getByLabelText('手机号'), phone);
  await userEvent.type(screen.getByLabelText('密码'), password);
  await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }));
}

beforeEach(() => {
  mockHook(useAuthControllerLogin, loginMock.hook);
  localStorage.clear();
});

describe('LoginPage', () => {
  it('手机号与密码必填校验', async () => {
    renderLoginPage();
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }));
    expect(await screen.findByText('请输入手机号')).toBeInTheDocument();
    expect(await screen.findByText('请输入密码')).toBeInTheDocument();
    expect(loginMock.mutate).not.toHaveBeenCalled();
  });

  it('填写后提交调用登录接口', async () => {
    renderLoginPage();
    await fillAndSubmit('19900000000', 'REDACTED');
    expect(loginMock.mutate).toHaveBeenCalledWith({
      data: { phone: '19900000000', password: 'REDACTED' },
    });
  });

  it('登录成功写入登录态并跳转来源页', async () => {
    const user = { id: 'u1', username: '张三' };
    renderLoginPage('/login');
    await fillAndSubmit('19900000000', 'REDACTED');
    loginMock.triggerSuccess({
      data: { accessToken: 'token-1', user },
    });
    await screen.findByText('首页探测');
    expect(localStorage.getItem('token')).toBe('token-1');
  });

  it('携带 from 状态时登录后跳转该页', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/bills" element={<div>账单页探测</div>} />
      </Routes>,
      { route: { pathname: '/login', state: { from: '/bills' } } },
    );
    await fillAndSubmit('19900000000', 'REDACTED');
    loginMock.triggerSuccess({
      data: { accessToken: 'token-1', user: { id: 'u1' } },
    });
    await screen.findByText('账单页探测');
  });

  it('登录失败展示后端错误消息', async () => {
    renderLoginPage();
    await fillAndSubmit('19900000000', 'wrong');
    loginMock.triggerError(new Error('手机号或密码错误'));
    expect(await screen.findByText('手机号或密码错误')).toBeInTheDocument();
  });
});
