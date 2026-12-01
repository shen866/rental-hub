import { Form } from 'antd-mobile';
import FeeEditor from '../../components/FeeEditor';

/** 退租结算的独立费用可以保留说明。 */
export default function CheckoutExtraFeeFields() {
  return (
    <Form.Item name="extraFees" noStyle>
      <FeeEditor title="卫生费等费用" amountLabel="金额（元）" withNote />
    </Form.Item>
  );
}
