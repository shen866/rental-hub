import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { BillStatementDto } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

/** 整单卡片的查看、分享和收款入口按同一套权限及余额显示。 */
export default function useStatementCardActions(statement: BillStatementDto) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [sharing, setSharing] = useState(false);
  const canCollect = hasPermission(user, 'payment:collect');
  const actions = [
    {
      key: 'detail',
      text: '查看详情',
      onClick: () => void navigate(`/bills/${statement.id}`),
    },
    ...(canCollect
      ? [{ key: 'share', text: '分享账单', onClick: () => setSharing(true) }]
      : []),
    ...(canCollect && statement.collectibleAmount > 0
      ? [
          {
            key: 'collect',
            text: '去收款',
            onClick: () =>
              void navigate(
                `/leases/${statement.leaseId}/collect?statementId=${statement.id}`,
              ),
          },
        ]
      : []),
    ...(canCollect && statement.recoverableAmount > 0
      ? [
          {
            key: 'recovery',
            text: '登记追缴',
            onClick: () =>
              void navigate(
                `/leases/${statement.leaseId}/collect?purpose=recovery&statementId=${statement.id}`,
              ),
          },
        ]
      : []),
  ];
  return {
    actions,
    sharing,
    closeShare: () => setSharing(false),
    openFee: (feeId: string) => {
      void navigate({
        pathname: `/bills/${statement.id}`,
        search: new URLSearchParams({ fee: feeId }).toString(),
      });
    },
  };
}
