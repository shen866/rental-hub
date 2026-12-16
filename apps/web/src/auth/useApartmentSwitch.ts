import { Dialog } from 'antd-mobile';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useApartmentHome } from '../hooks/usePageBack';
import { useAuth } from './AuthContext';

/** 选择页保留原会话。核对未确认的收付款后才允许离开经营页。 */
export default function useApartmentSwitch() {
  const { apartment } = useAuth();
  const cache = useQueryClient();
  const home = useApartmentHome();
  const busy = useIsMutating() > 0;
  const hasPendingPayment =
    !!apartment &&
    !busy &&
    Object.keys(localStorage).some((key) =>
      key.startsWith('pending:' + apartment.membershipId + ':'),
    );
  /** 浏览器直接退到首页时，进入另一套公寓也要先核对上笔交易。 */
  async function confirmSwitch(targetId?: string) {
    if (cache.isMutating()) return false;
    if (!apartment || apartment.apartmentId === targetId) return true;
    const epoch = localStorage.getItem('apartmentEpoch');
    const keys = Object.keys(localStorage).filter((k) =>
      k.startsWith('pending:' + apartment.membershipId + ':'),
    );
    if (keys.length) {
      const confirmed = await Dialog.confirm({
        title: '有未确认的收付款',
        content: '请先查阅本公寓收支流水，确认交易结果后再切换。',
        confirmText: '已核对流水',
        cancelText: '返回核对',
      });
      if (
        !confirmed ||
        epoch !== localStorage.getItem('apartmentEpoch') ||
        cache.isMutating()
      )
        return false;
      keys.forEach((k) => localStorage.removeItem(k));
    }
    return true;
  }
  async function switchApartment() {
    if (apartment && (await confirmSwitch())) home('/my-apartments');
  }
  return { busy, switchApartment, confirmSwitch, hasPendingPayment };
}
