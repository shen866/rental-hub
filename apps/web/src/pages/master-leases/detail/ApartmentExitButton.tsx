import { useState } from 'react';
import { Button, Input, Toast } from 'antd-mobile';
import dayjs from 'dayjs';
import { useQueryClient } from '@tanstack/react-query';
import { useMasterLeasesControllerExit } from '@rental-hub/api-client';
import Form from '../../../components/Form';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { amountRule } from '../../../lib/amount-rule';
import { getErrorMessage } from '../../../lib/format';

/** 退出时登记独立收支，保留既有账单、押金及预付款。 */
export default function ApartmentExitButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const cache = useQueryClient();
  const mutation = useMasterLeasesControllerExit({
    mutation: {
      onSuccess: async () => {
        setOpen(false);
        Toast.show('公寓已退出');
        await cache.invalidateQueries();
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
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
    <>
      <Button
        color="danger"
        fill="outline"
        size="small"
        onClick={() => setOpen(true)}
      >
        退出
      </Button>
      <ResponsivePopup
        formLayout
        label="退出公寓"
        visible={open}
        onClose={() => setOpen(false)}
      >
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
      </ResponsivePopup>
    </>
  );
}
