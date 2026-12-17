import { useNavigate } from 'react-router-dom';
import { useAccountAccessControllerSelf } from '@rental-hub/api-client';
import useApartmentSwitch from '../../auth/useApartmentSwitch';

/** 个人菜单和公寓空态共用创建额度与切换前的收付款核对。 */
export default function useApartmentAccess() {
  const navigate = useNavigate();
  const { busy, confirmSwitch } = useApartmentSwitch();
  const self = useAccountAccessControllerSelf({
    query: { refetchOnWindowFocus: true, gcTime: 0 },
  });
  const quota = self.data?.data;
  const atLimit =
    !!quota && quota.apartments >= 0 && quota.owned >= quota.apartments;

  async function startCreation() {
    if (quota && !atLimit && (await confirmSwitch()))
      void navigate('/my-apartments/new');
  }

  return { self, busy, confirmSwitch, atLimit, startCreation };
}
