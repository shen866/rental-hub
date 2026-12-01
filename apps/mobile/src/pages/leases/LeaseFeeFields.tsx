import { Form } from 'antd-mobile';
import FeeEditor from '../../components/FeeEditor';

/** 租约附加费按期收取。 */
export default function LeaseFeeFields() {
  return (
    <Form.Item name="fees" noStyle>
      <FeeEditor title="附加费" amountLabel="每期金额（元）" />
    </Form.Item>
  );
}
