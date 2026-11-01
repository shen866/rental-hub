import { Button, NoticeBar } from 'antd-mobile';
import { useState } from 'react';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { isBillCollectible, outstanding } from '../../lib/bills';
import { money } from '../../lib/format';
import PaymentSheet from './PaymentSheet';

/** 在金额摘要附近提供当前账单唯一的主收款操作。 */
export default function BillPaymentAction({
  bill,
  presentation,
  onSaved,
}: {
  bill: BillDetailResponseDto;
  presentation: 'page' | 'popup';
  onSaved: () => void;
}) {
  const can = usePermission();
  const [paying, setPaying] = useState(false);
  if (!isBillCollectible(bill)) return null;
  if (!can(PERMISSIONS.billManage)) {
    return (
      <NoticeBar
        color="info"
        content="当前角色仅可查看，收款需要账单管理权限。"
      />
    );
  }
  const button = (
    <Button block color="primary" onClick={() => setPaying(true)}>
      登记收款 {money(outstanding(bill))}
    </Button>
  );
  return (
    <>
      {presentation === 'page' ? (
        <footer className="bottom-action">{button}</footer>
      ) : (
        <section className="invoice-actions">{button}</section>
      )}
      <PaymentSheet
        bill={paying ? bill : null}
        onClose={() => setPaying(false)}
        onSaved={onSaved}
      />
    </>
  );
}
