import { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useAccountAccessControllerEnter } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../lib/format';

/** 取得新凭证后才替换原会话，清除上一套公寓的业务缓存，只在公寓匹配时恢复直达链接。 */
export default function useEnterApartment() {
  const destination = useRef<string | undefined>(undefined);
  const { operate } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const cache = useQueryClient();
  const enter = useAccountAccessControllerEnter({
    mutation: {
      gcTime: 0,
      onError: (error) => {
        Toast.show(getErrorMessage(error));
        void cache.invalidateQueries({ type: 'active' });
      },
      onSuccess: ({ data }) => {
        const epoch = crypto.randomUUID();
        localStorage.setItem('apartmentEpoch', epoch);
        sessionStorage.setItem('lastMembership', data.membershipId);
        cache.removeQueries({
          type: 'inactive',
          predicate: ({ queryKey }) =>
            queryKey[0] !== 'page-state' || queryKey[1] !== '/my-apartments',
        });
        if (location.pathname === '/my-apartments' && location.state) {
          // 已成功选择公寓，返回首页时不再显示本次外部链接。
          window.history.replaceState(
            { ...window.history.state, usr: null },
            '',
          );
        }
        operate(data, epoch);
        const base = '/a/' + data.apartmentId + '/';
        const target = destination.current;
        void navigate(target?.startsWith(base) ? target : base + 'dashboard', {
          replace: location.pathname === '/my-apartments/new',
        });
      },
    },
  });
  function open(apartmentId: string, target?: string) {
    destination.current = target;
    enter.mutate({ data: { apartmentId } });
  }
  return { open, isPending: enter.isPending, isError: enter.isError };
}
