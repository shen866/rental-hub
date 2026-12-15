import { useNavigate } from 'react-router-dom';
import { Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useAccountAccessControllerEnter } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../lib/format';

/** 取得新凭证后才替换原会话，清除上一套公寓的业务缓存，只在公寓匹配时恢复直达链接。 */
export default function useEnterApartment(target?: string) {
  const { operate } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  return useAccountAccessControllerEnter({
    mutation: {
      gcTime: 0,
      onError: (error) => Toast.show(getErrorMessage(error)),
      onSuccess: ({ data }) => {
        const epoch = crypto.randomUUID();
        localStorage.setItem('apartmentEpoch', epoch);
        sessionStorage.setItem('lastMembership', data.membershipId);
        cache.removeQueries({ type: 'inactive' });
        operate(data, epoch);
        const base = '/a/' + data.apartmentId + '/';
        void navigate(target?.startsWith(base) ? target : base + 'dashboard', {
          replace: true,
        });
      },
    },
  });
}
