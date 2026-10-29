import { Button, Space, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useBillsControllerRemove,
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

type Action = 'adjust' | 'refund' | 'writeOff' | 'void' | 'remove' | null;

/** 按当前账单状态和现金流显示可执行处置，成功后统一读取后端最新快照。 */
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
  const remove = useBillsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('账单已删除');
        void navigate('/bills');
      },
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
  const canVoid =
    !hasCash &&
    ['UNPAID', 'PENDING', 'UNVERIFIED', 'PAID'].includes(bill.status);
  const canRemove =
    !hasCash &&
    bill.totalAmount === 0 &&
    ['PAID', 'VOID'].includes(bill.status);
  return (
    <Can permission={PERMISSIONS.billManage}>
      <Space wrap>
        {bill.source === 'PERIODIC' &&
          !['VOID', 'WRITTEN_OFF', 'UNVERIFIED'].includes(bill.status) && (
            <Button size="small" onClick={() => setAction('adjust')}>
              调整金额
            </Button>
          )}
        {refundable && (
          <Button size="small" onClick={() => setAction('refund')}>
            登记退付
          </Button>
        )}
        {bill.items.some((item) => item.category === 'UTILITY') &&
          ['UNPAID', 'PENDING', 'UNVERIFIED', 'REFUND_PENDING'].includes(
            bill.status,
          ) && (
            <>
              <Button
                size="small"
                onClick={() =>
                  void navigate(
                    `/meter-readings?leaseId=${bill.leaseId}&month=${bill.billingDate.slice(0, 7)}`,
                  )
                }
              >
                读数补录/更正
              </Button>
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
            </>
          )}
        {bill.status === 'UNPAID' && bill.confirmedAmount > bill.paidAmount && (
          <Button size="small" onClick={() => setAction('writeOff')}>
            核销
          </Button>
        )}
        {canVoid && (
          <Button
            size="small"
            color="danger"
            fill="none"
            onClick={() => setAction('void')}
          >
            作废
          </Button>
        )}
        {canRemove && (
          <Button
            size="small"
            color="danger"
            fill="none"
            onClick={() => setAction('remove')}
          >
            删除
          </Button>
        )}
      </Space>
      <BillAdjustmentForm
        key={bill.revision}
        bill={bill}
        open={action === 'adjust'}
        onClose={() => setAction(null)}
        onSaved={onChanged}
      />
      <RefundSheet
        bill={bill}
        open={action === 'refund'}
        onClose={() => setAction(null)}
        onSaved={onChanged}
      />
      <ConfirmSheet
        open={action === 'writeOff'}
        title="核销账单"
        description="确认尾款无法收回，核销后不再计入待收。"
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
        description="作废后不可恢复，后端会再次校验账单与现金流状态。"
        loading={voidBill.isPending}
        onClose={() => setAction(null)}
        onConfirm={() => voidBill.mutate({ id: bill.id })}
      />
      <ConfirmSheet
        open={action === 'remove'}
        title="删除零额账单"
        description="仅零额且无现金流的已结清或已作废账单可删除。"
        loading={remove.isPending}
        onClose={() => setAction(null)}
        onConfirm={() => remove.mutate({ id: bill.id })}
      />
    </Can>
  );
}
