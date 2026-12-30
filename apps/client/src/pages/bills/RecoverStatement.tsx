import { billsControllerRecoverStatement } from '@rental-hub/api-client';
import {
  Amount,
  OperatingAction,
  PaymentMethodField,
} from '../../components/business';
import { receipt } from '../../components/business/payment';
import { Info } from '../../components/ui';
import { money } from '../../lib/money';

export function RecoverStatement({
  apartmentId,
  statementId,
  remaining,
  done,
}: {
  apartmentId: string;
  statementId: string;
  remaining: number;
  done: () => void;
}) {
  return (
    <OperatingAction
      id={apartmentId}
      title="确认追缴"
      done={done}
      posting={['追缴', statementId]}
      confirm="确认已收到这笔款项？款项将按整单剩余核销损失分摊。"
      run={(form, request, key) =>
        billsControllerRecoverStatement(
          statementId,
          receipt(form, key),
          request,
        )
      }
    >
      <Info label="可追缴">{money(remaining)}</Info>
      <Amount label="本次追缴（元）" defaultValue={remaining} max={remaining} />
      <PaymentMethodField label="收款方式" />
      <small>仅登记本次实收，未追回的部分仍保留为核销损失。</small>
    </OperatingAction>
  );
}
