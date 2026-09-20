import { useState } from 'react';
import { App, Button, Form, Input, InputNumber, Modal, Typography } from 'antd';
import {
  useExpensesControllerList,
  useExpensesControllerRecordUtilityBill,
} from '@rental-hub/api-client';
import type {
  Expense,
  MasterLeaseUtilityBillingMode,
} from '@rental-hub/api-client';
import { EnumStatusTag, ResizableTable } from '../../../components';
import type { ResizableColumnType } from '../../../components';
import {
  enumLabel,
  EXPENSE_CATEGORY,
  EXPENSE_STATUS,
} from '../../../constants/enums';
import { formatAmount, formatDate } from '../../../lib/format';
import { usePagination } from '../../../hooks/usePagination';
import { useStickyTable } from '../../../hooks/useStickyScroll';
import { useErrorMessage } from '../../../lib/http';

/** 房东直缴水电账单录入表单 */
interface UtilityBillFormValues {
  waterAmount: number;
  powerAmount: number;
  note?: string;
}

/** 应付记录 Tab：该拿房合同下的应付列表（房东直缴时可录入水电账单） */
export function ExpensesTab({
  masterLeaseId,
  utilityBillingMode,
}: {
  masterLeaseId: string;
  utilityBillingMode?: MasterLeaseUtilityBillingMode;
}) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const { page, pageSize, pagination } = usePagination();
  const expensesQuery = useExpensesControllerList({
    masterLeaseId,
    page,
    pageSize,
  });

  const [utilityBillTarget, setUtilityBillTarget] = useState<Expense | null>(
    null,
  );
  const [utilityBillForm] = Form.useForm<UtilityBillFormValues>();

  const recordUtilityBillMutation = useExpensesControllerRecordUtilityBill({
    mutation: {
      onSuccess: () => {
        message.success('水电账单已录入');
        setUtilityBillTarget(null);
        void expensesQuery.refetch();
      },
      onError: showError,
    },
  });

  const onRecordUtilityBill = async () => {
    if (!utilityBillTarget) {
      return;
    }
    const values = await utilityBillForm.validateFields();
    recordUtilityBillMutation.mutate({
      id: utilityBillTarget.id,
      data: {
        waterAmount: values.waterAmount,
        powerAmount: values.powerAmount,
        note: values.note,
      },
    });
  };

  const columns: ResizableColumnType<Expense>[] = [
    {
      title: '账期',
      dataIndex: 'billingDate',
      key: 'billingDate',
      width: 115,
      minWidth: 100,
      render: (v: string) => formatDate(v),
    },
    {
      title: '类别',
      key: 'category',
      width: 140,
      minWidth: 100,
      render: (_, r) => {
        const categories = [
          ...new Set((r.items ?? []).map((item) => item.category)),
        ];
        return categories.length > 0
          ? categories.map((c) => enumLabel(EXPENSE_CATEGORY, c)).join('、')
          : '-';
      },
    },
    {
      title: '金额',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      minWidth: 80,
      render: (v: string) => <EnumStatusTag map={EXPENSE_STATUS} value={v} />,
    },
    {
      title: '应付日期',
      dataIndex: 'dueDate',
      key: 'dueDate',
      width: 115,
      minWidth: 100,
      render: (v: string) => formatDate(v),
    },
    {
      title: '操作',
      key: 'action',
      width: 140,
      minWidth: 120,
      align: 'right',
      fixed: 'right',
      render: (_, r) =>
        // 房东直缴的待录账应付，按房东账单录入水电金额
        r.status === 'PENDING' && utilityBillingMode === 'LANDLORD_BILL' ? (
          <Button
            type="link"
            size="small"
            onClick={() => setUtilityBillTarget(r)}
          >
            录入水电账单
          </Button>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <>
      <ResizableTable
        rowKey="id"
        loading={expensesQuery.isLoading}
        columns={columns}
        dataSource={expensesQuery.data?.data?.items ?? []}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{
          ...pagination,
          total: expensesQuery.data?.data?.total ?? 0,
        }}
      />

      <Modal
        title="录入水电账单"
        open={utilityBillTarget !== null}
        onOk={() => void onRecordUtilityBill()}
        confirmLoading={recordUtilityBillMutation.isPending}
        onCancel={() => setUtilityBillTarget(null)}
        destroyOnHidden
        width={480}
      >
        <Typography.Paragraph type="secondary">
          按房东提供的水电账单实报实销，录入后该应付转为待支付。
        </Typography.Paragraph>
        <Form form={utilityBillForm} layout="vertical" preserve={false}>
          <Form.Item
            name="waterAmount"
            label="水费金额"
            rules={[{ required: true, message: '请输入水费金额' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="powerAmount"
            label="电费金额"
            rules={[{ required: true, message: '请输入电费金额' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
