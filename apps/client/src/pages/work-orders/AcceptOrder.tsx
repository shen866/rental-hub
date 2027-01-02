import { useNavigate } from 'react-router-dom';
import { TextInput } from '@rental-hub/ui';
import { useScope } from '../../auth/useScope';
import { useRef } from 'react';
import { workOrdersControllerAccept } from '@rental-hub/api-client';
import { OperatingAction } from '../../components/business';
export function AcceptOrder({
  id,
  close,
  cost,
  orderId,
}: {
  id: string;
  close: () => void;
  cost: number;
  orderId: string;
}) {
  const navigate = useNavigate();
  const { can } = useScope();
  const next = useRef('');
  const canPay =
    cost > 0 && can(id, 'expense:view') && can(id, 'disbursement:pay');
  return (
    <OperatingAction
      id={id}
      title="验收通过"
      done={() => {
        close();
        if (next.current)
          void navigate('/expenses?apt=' + id + '&item=' + next.current);
      }}
      run={async (form, r) => {
        const { data } = await workOrdersControllerAccept(orderId, r);
        next.current = canPay && form.has('pay') ? (data.expenseId ?? '') : '';
      }}
    >
      {canPay && (
        <TextInput
          type="checkbox"
          name="pay"
          label="验收后继续核对支出并付款"
        />
      )}
    </OperatingAction>
  );
}
