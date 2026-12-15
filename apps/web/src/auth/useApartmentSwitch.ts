import { Dialog } from 'antd-mobile';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

/** 选择页保留原会话。核对未确认的收付款后才允许离开经营页。 */
export default function useApartmentSwitch() {
  const { apartment } = useAuth();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const hasPendingPayment =
    !!apartment &&
    !busy &&
    Object.keys(localStorage).some((key) =>
      key.startsWith('pending:' + apartment.membershipId + ':'),
    );
  /** 同一公寓内的导航无需作废会话或重新登录。 */
  async function switchApartment() {
    if (!apartment || cache.isMutating()) return;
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
        return;
      keys.forEach((k) => localStorage.removeItem(k));
    }
    void navigate('/my-apartments');
  }
  return { busy, switchApartment, hasPendingPayment };
}
