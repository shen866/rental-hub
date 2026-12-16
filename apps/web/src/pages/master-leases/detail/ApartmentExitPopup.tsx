import { Input, Toast } from 'antd-mobile';
import dayjs from 'dayjs';
import { useQueryClient } from '@tanstack/react-query';
import { useMasterLeasesControllerExit } from '@rental-hub/api-client';
import Form from '../../../components/Form';
import CompactTaskOverlay from '../../../components/CompactTaskOverlay';
import { amountRule } from '../../../lib/amount-rule';
import { getErrorMessage } from '../../../lib/format';

/** 退出时登记独立收支，保留既有账单、押金及预付款。 */
export default function ApartmentExitPopup({
  id,
  open,
  onClose,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
}) {
  const cache = useQueryClient();
  const mutation = useMasterLeasesControllerExit({
    mutation: {
      onSuccess: async () => {
        onClose();
        Toast.show('公寓已退出');
        await cache.invalidateQueries();
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  /** 将本地时间和结算金额转换为退出登记参数。 */
  function submit(values: {
    exitedAt: string;
    income: string;
    expense: string;
  }) {
    if (!mutation.isPending)
      mutation.mutate({
        id,
        data: {
          exitedAt: new Date(values.exitedAt).toISOString(),
          income: Number(values.income),
          expense: Number(values.expense),
        },
      });
  }
  return (
    <CompactTaskOverlay label="退出公寓" visible={open} onClose={onClose}>
      {open && (
        <Form
          initialValues={{
            exitedAt: dayjs().format('YYYY-MM-DDTHH:mm'),
            income: '0',
            expense: '0',
          }}
          onFinish={submit}
          footer={
            <Form.Submit
              size="small"
              color="danger"
              loading={mutation.isPending}
            >
              确认退出
            </Form.Submit>
          }
        >
          <p>
            确认后，仍在履约的房间合同将直接解约，已有账单、押金和预付款保留。
          </p>
          <Form.Item
            name="exitedAt"
            label="退出时间"
            rules={[{ required: true }]}
          >
            <input className="field-input" type="datetime-local" required />
          </Form.Item>
          <div className="form-field-pair">
            <Form.Item
              name="income"
              label="退出结算收入（元）"
              rules={[{ required: true }, amountRule()]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <Form.Item
              name="expense"
              label="退出结算支出（元）"
              rules={[{ required: true }, amountRule()]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
          </div>
        </Form>
      )}
    </CompactTaskOverlay>
  );
}
