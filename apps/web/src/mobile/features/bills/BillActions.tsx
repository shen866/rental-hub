import { Button, Space, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
  type BillDetailResponseDto,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import { errorMessage } from '../../lib/format';
import BillAdjustmentForm from './BillAdjustmentForm';
import RefundSheet from './RefundSheet';

type Action = 'adjust' | 'refund' | 'writeOff' | 'void' | null;

/** 仅提供保留审计事实的账单处置，不提供物理删除。 */
export default function BillActions({
  bill,
  onChanged,
}: {
  bill: BillDetailResponseDto;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [action, setAction] = useState<Action>(null);
  const [retrying, setRetrying] = useState(false);
  const success = (message: string) => {
    Toast.show(message);
    setAction(null);
    onChanged();
  };
  const writeOff = useBillsControllerWriteOff({
    mutation: {
      onSuccess: () => success('账单已核销'),
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const voidBill = useBillsControllerVoid({
    mutation: {
      onSuccess: () => success('账单已作废'),
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const retry = useBillsControllerRetryBilling({
    mutation: {
      onSuccess() {
        setRetrying(false);
        Toast.show('已按读数重新出账');
        onChanged();
      },
      onError(error) {
        setRetrying(false);
        Toast.show(errorMessage(error));
      },
    },
  });
  const hasCash = bill.paidAmount !== 0 || bill.payments.length > 0;
  const refundable = bill.paidAmount - bill.totalAmount > 0;
  const adjustable =
    bill.source === 'PERIODIC' &&
    !['VOID', 'WRITTEN_OFF', 'UNVERIFIED'].includes(bill.status);
  const canVoid =
    !hasCash &&
    ['UNPAID', 'PENDING', 'UNVERIFIED', 'PAID'].includes(bill.status);
  return (
    <Can permission={PERMISSIONS.billManage}>
      <Space wrap>
        {adjustable && (
          <Button size="small" onClick={() => setAction('adjust')}>
            调整
          </Button>
        )}
        {refundable && (
          <Button size="small" onClick={() => setAction('refund')}>
            退付
          </Button>
        )}
        {bill.status === 'PENDING' && (
          <Button
            size="small"
            loading={retrying}
            onClick={() => {
              setRetrying(true);
              retry.mutate({ id: bill.id });
            }}
          >
            重新出账
          </Button>
        )}
        {bill.status === 'UNPAID' && bill.totalAmount > bill.paidAmount && (
          <Can permission={PERMISSIONS.billWriteOff}>
            <Button
              size="small"
              color="warning"
              onClick={() => setAction('writeOff')}
            >
              核销
            </Button>
          </Can>
        )}
        {canVoid && (
          <Can permission={PERMISSIONS.billVoid}>
            <Button
              size="small"
              color="danger"
              fill="none"
              onClick={() => setAction('void')}
            >
              作废
            </Button>
          </Can>
        )}
        <Button
          size="small"
          fill="none"
          onClick={() => void navigate(`/bills/${bill.id}/history`)}
        >
          历史
        </Button>
      </Space>
      <BillAdjustmentForm
        bill={bill}
        open={action === 'adjust'}
        onClose={() => setAction(null)}
        onSaved={() => success('账单已调整')}
      />
      <RefundSheet
        bill={bill}
        open={action === 'refund'}
        onClose={() => setAction(null)}
        onSaved={() => success('退付已登记')}
      />
      <ConfirmSheet
        open={action === 'writeOff'}
        title="核销坏账"
        description="核销后不再计入待收，但保留应收事实和后续追缴记录。"
        reasonRequired
        loading={writeOff.isPending}
        onClose={() => setAction(null)}
        onConfirm={(note) =>
          writeOff.mutate({ id: bill.id, data: { note: note ?? '' } })
        }
      />
      <ConfirmSheet
        open={action === 'void'}
        title="作废账单"
        description="作废保留原账单与审计记录，不能物理删除。"
        loading={voidBill.isPending}
        onClose={() => setAction(null)}
        onConfirm={() => voidBill.mutate({ id: bill.id })}
      />
    </Can>
  );
}
