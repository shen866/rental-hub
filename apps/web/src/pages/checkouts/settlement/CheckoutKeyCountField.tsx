import { Input } from 'antd-mobile';
import { useLeaseChargesControllerSummary } from '@rental-hub/api-client';
import Form from '../../../components/Form';
import { amountRule } from '../../../lib/amount-rule';
import { formatMoney } from '../../../lib/format';

/** 结算登记实际退还钥匙数量和押金总额，均可填 0。 */
export default function CheckoutKeyCountField({
  leaseId,
}: {
  leaseId: string;
}) {
  const summary = useLeaseChargesControllerSummary(leaseId);
  const data = summary.data?.data;
  const hasKeys =
    data?.keyHolding == null ||
    data.keyHolding > 0 ||
    data.keyDepositBalance > 0;
  return (
    <>
      <div className="form-field-pair">
        <Form.Item
          name="returnedKeyCount"
          label="本次退还钥匙（把）"
          rules={[
            {
              required: Boolean(data && hasKeys),
              message: '请填写实际退还数量，未退填 0',
            },
          ]}
          description={
            summary.isError
              ? '钥匙记录加载失败，请核对后结算'
              : `${data?.keyHolding == null ? '历史钥匙数量未记录' : `未退回 ${data.keyHolding} 把`}，未退押金 ${formatMoney(data?.keyDepositBalance)}`
          }
        >
          <Input
            className="field-input"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
          />
        </Form.Item>
        <Form.Item
          name="keyRefundAmount"
          label="本次退还钥匙押金（元）"
          rules={[
            amountRule(),
            {
              required: (data?.keyDepositBalance ?? 0) > 0,
              message: '请填写本次退还的钥匙押金，未退填 0',
            },
          ]}
          description="填写实际退还总额，未退部分在本次结算中扣除"
        >
          <Input
            className="field-input"

            inputMode="decimal"
            placeholder="可填 0"
          />
        </Form.Item>
      </div>
    </>
  );
}
