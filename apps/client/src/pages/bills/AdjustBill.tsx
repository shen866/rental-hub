import { billsControllerCreateDifference } from '@rental-hub/api-client';
import { Amount, Reason, OperatingAction } from '../../components/business';
import { FormItem, Choice } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
function differenceType(form: FormData) {
  const type = read(form, 'type');
  if (type === 'SUPPLEMENT' || type === 'REDUCTION' || type === 'REFUND')
    return type;
  throw new Error('请选择调整方式');
}
export function AdjustBill({
  id,
  close,
  item,
  revision,
}: {
  id: string;
  close: () => void;
  item: string;
  revision: number;
}) {
  return (
    <OperatingAction
      done={close}
      id={id}
      title="开具差额单"
      run={(f, r, key) =>
        billsControllerCreateDifference(
          item,
          {
            requestId: key,
            revision,
            type: differenceType(f),
            amount: Number(read(f, 'amount')),
            reason: read(f, 'reason'),
          },
          r,
        )
      }
    >
      <FormItem label="调整方式">
        <Choice
          label="调整方式"
          name="type"
          options={[
            { value: 'SUPPLEMENT', label: '补收' },
            { value: 'REDUCTION', label: '减免' },
            { value: 'REFUND', label: '退费' },
          ]}
        />
      </FormItem>
      <Amount />
      <Reason />
    </OperatingAction>
  );
}
