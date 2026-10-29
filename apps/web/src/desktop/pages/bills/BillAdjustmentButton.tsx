import { SnapshotChanges } from '../../components/SnapshotChanges';
import { ResizableTable } from '../../components';
import { formatDateTime } from '../../lib/format';
import { useState } from 'react';
import { App, Button, Form, Input, InputNumber, Modal } from 'antd';
import {
  useBillsControllerAdjust,
  useBillsControllerHistory,
  type Bill,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

/** 金额调整显示原额并要求原因；使用用户打开时的版本拒绝覆盖并发修改。 */
export function BillAdjustmentButton({
  bill,
  onSuccess,
}: {
  bill: Bill;
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const mutation = useBillsControllerAdjust({
    mutation: {
      onSuccess: () => {
        message.success('调整已保存，多收金额请登记退款');
        setOpen(false);
        onSuccess();
      },
      onError: useErrorMessage(),
    },
  });
  return (
    <>
      <Button
        size="small"
        onClick={() => {
          form.resetFields();
          setOpen(true);
        }}
      >
        调整金额
      </Button>
      <Modal
        title="调整账单金额"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={mutation.isPending}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values: {
            reason: string;
            amounts: Record<string, number>;
          }) => {
            mutation.mutate({
              id: bill.id,
              data: {
                revision: bill.revision,
                reason: values.reason,
                items: Object.entries(values.amounts).map(
                  ([itemId, amount]) => ({ itemId, amount }),
                ),
              },
            });
          }}
        >
          {(bill.items ?? [])
            .filter(
              (item) => !item.confirmation || item.confirmation === 'CONFIRMED',
            )
            .map((item) => (
              <Form.Item
                key={item.id}
                name={['amounts', item.id]}
                label={`${item.name}（原额 ${item.amount} 元）`}
                initialValue={item.amount}
                rules={[{ required: true }]}
              >
                <InputNumber min={0} precision={2} />
              </Form.Item>
            ))}
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/** 金额与状态变更历史，不覆盖原始操作记录。 */
export function BillHistory({ billId }: { billId: string }) {
  const { data, isLoading } = useBillsControllerHistory(billId);
  return (
    <ResizableTable
      rowKey="id"
      size="small"
      loading={isLoading}
      dataSource={data?.data ?? []}
      scroll={{ x: 'max-content' }}
      columns={[
        {
          title: '操作',
          dataIndex: 'action',
          width: 110,
          minWidth: 90,
          render: (value: string) =>
            ({
              ADJUSTMENT: '金额调整',
              VOID: '作废',
              WRITE_OFF: '核销',
              READING_CORRECTION: '读数更正',
            })[value] ?? value,
        },
        { title: '原因', dataIndex: 'reason', width: 200, minWidth: 140 },
        {
          title: '时间',
          dataIndex: 'createdAt',
          width: 170,
          minWidth: 130,
          render: formatDateTime,
        },
      ]}
      expandable={{
        expandedRowRender: (row) => (
          <SnapshotChanges before={row.before} after={row.after} />
        ),
      }}
    />
  );
}
