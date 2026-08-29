import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider, useAuth, type CurrentUser } from './AuthContext';

const user: CurrentUser = {
  id: 'u1',
  phone: '19900000000',
  username: '张三',
  role: { id: 'r1', name: '管家', permissions: ['bill:view', 'lease:manage'] },
};

function readStoredUser(): CurrentUser {
  return JSON.parse(localStorage.getItem('user') ?? '') as CurrentUser;
}

beforeEach(() => {
  localStorage.clear();
});

describe('AuthProvider 初始状态', () => {
  it('无登录痕迹时 token 与 user 均为空', () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });
    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(result.current.grantedPermissions).toEqual([]);
  });

  it('从 localStorage 恢复已登录用户', () => {
    localStorage.setItem('token', 't-1');
    localStorage.setItem('user', JSON.stringify(user));
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });
    expect(result.current.token).toBe('t-1');
    expect(result.current.user?.username).toBe('张三');
    expect(result.current.grantedPermissions).toEqual([
      'bill:view',
      'lease:manage',
    ]);
  });

  it('localStorage 中 user JSON 损坏时回退为未登录', () => {
    localStorage.setItem('token', 't-1');
    localStorage.setItem('user', '{broken json');
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });
    expect(result.current.token).toBe('t-1');
    expect(result.current.user).toBeNull();
  });
});

describe('signIn / signOut / setUser', () => {
  it('signIn 更新状态并持久化', () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    act(() => {
      result.current.signIn('t-2', user);
    });

    expect(result.current.token).toBe('t-2');
    expect(result.current.user?.id).toBe('u1');
    expect(localStorage.getItem('token')).toBe('t-2');
    expect(readStoredUser()).toMatchObject({ id: 'u1' });
  });

  it('signOut 清空状态并移除持久化数据', () => {
    localStorage.setItem('token', 't-1');
    localStorage.setItem('user', JSON.stringify(user));
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    act(() => {
      result.current.signOut();
    });

    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('setUser 仅更新用户信息，token 不变', () => {
    localStorage.setItem('token', 't-1');
    localStorage.setItem('user', JSON.stringify(user));
    const next: CurrentUser = { ...user, username: '李四' };
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    act(() => {
      result.current.setUser(next);
    });

    expect(result.current.token).toBe('t-1');
    expect(result.current.user?.username).toBe('李四');
    expect(readStoredUser().username).toBe('李四');
  });
});

describe('hasPermission', () => {
  it('精确匹配已授权权限', () => {
    localStorage.setItem('token', 't-1');
    localStorage.setItem('user', JSON.stringify(user));
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });
    expect(result.current.hasPermission('bill:view')).toBe(true);
    expect(result.current.hasPermission('lease:manage')).toBe(true);
    expect(result.current.hasPermission('bill:manage')).toBe(false);
  });

  it('通配符 "*" 拥有全部权限', () => {
    const owner: CurrentUser = {
      ...user,
      role: { id: 'r0', name: '所有者', permissions: ['*'] },
    };
    localStorage.setItem('token', 't');
    localStorage.setItem('user', JSON.stringify(owner));
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });
    expect(result.current.hasPermission('anything:manage')).toBe(true);
  });

  it('未登录时无任何权限', () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });
    expect(result.current.hasPermission('bill:view')).toBe(false);
  });
});

describe('useAuth', () => {
  it('在 AuthProvider 外使用时抛出错误', () => {
    expect(() => renderHook(() => useAuth())).toThrow('useAuth');
  });
});
