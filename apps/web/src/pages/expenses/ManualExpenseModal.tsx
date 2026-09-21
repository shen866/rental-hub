import { useEffect } from 'react';
import {
  App,
  AutoComplete,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerAdjustManual,
  useExpensesControllerCreateManual,
  useExpensesControllerHistory,
  useMasterLeasesControllerList,
  type Expense,
  type ExpenseAudit,
  type ManualExpenseDto,
} from '@rental-hub/api-client';
import { ResizableTable } from '../../components';
import type { ResizableColumnType } from '../../components';
import { SnapshotChanges } from '../../components/SnapshotChanges';
import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 手工支出支付方式（排除已停用的押金抵扣） */
const MANUAL_EXPENSE_METHOD_OPTIONS = enumOptions(PAYMENT_METHOD).filter(
  (option) => option.value !== 'DEPOSIT_DEDUCT',
);

/** 手工支出表单值（日期字段为表单载体，提交时转 YYYY-MM-DD） */
interface ManualExpenseFormValues {
  apartmentId: string;
  masterLeaseId?: string;
  payee: string;
  expenseCategory: string;
  amount: number;
  method: string;
  occurredDate: Dayjs;
  dueDate: Dayjs;
  voucher?: string;
  note?: string;
}

/** 预填已知信息（如清退损失入口预填公寓、合同与分类） */
export interface ManualExpenseInitial {
  apartmentId?: string;
  masterLeaseId?: string;
  payee?: string;
  expenseCategory?: string;
  amount?: number;
}

/** 常见经营支出分类建议，支持自由输入 */
const EXPENSE_CATEGORY_SUGGESTIONS = [
  '清退损失',
  '维修',
  '赔偿',
  '中介费',
  '其他',
].map((value) => ({ value }));

function toDto(values: ManualExpenseFormValues): ManualExpenseDto {
  return {
    apartmentId: values.apartmentId,
    ...(values.masterLeaseId ? { masterLeaseId: values.masterLeaseId } : {}),
    payee: values.payee,
    expenseCategory: values.expenseCategory,
    amount: values.amount,
    method: values.method as NonNullable<ManualExpenseDto['method']>,
    occurredDate: values.occurredDate.format('YYYY-MM-DD'),
    dueDate: values.dueDate.format('YYYY-MM-DD'),
    ...(values.voucher ? { voucher: values.voucher } : {}),
    ...(values.note ? { note: values.note } : {}),
  };
}

/**
 * 手工经营支出登记（清退、维修、赔偿等）：公寓必填、拿房合同可选；
 * 支出按发生月份计入经营台账，登记即按发生日期与所选方式完成全额付款，无需另行点付款。
 */
export function ManualExpenseModal({
  open,
  initial,
  onClose,
  onSuccess,
}: {
  open: boolean;
  initial?: ManualExpenseInitial;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<ManualExpenseFormValues>();

  const apartmentsQuery = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentOptions = (apartmentsQuery.data?.data?.items ?? []).map(
    (apartment) => ({ label: apartment.name, value: apartment.id }),
  );

  const { data: masterLeaseData } = useMasterLeasesControllerList({
    pageSize: 1000,
  });
  const masterLeases = masterLeaseData?.data?.items ?? [];

  const selectedApartmentId = Form.useWatch('apartmentId', form);
  const masterLeaseOptions = masterLeases
    .filter(
      (ml) => !selectedApartmentId || ml.apartmentId === selectedApartmentId,
    )
    .map((ml) => ({
      label: `${ml.apartment?.name ?? ''}（房东：${ml.landlord?.name ?? ''}）`,
      value: ml.id,
    }));

  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue({
        apartmentId: initial?.apartmentId,
        masterLeaseId: initial?.masterLeaseId,
        payee: initial?.payee,
        expenseCategory: initial?.expenseCategory,
        amount: initial?.amount,
        method: 'BANK_TRANSFER',
        occurredDate: dayjs(),
        dueDate: dayjs(),
      });
    }
  }, [open]);

  const mutation = useExpensesControllerCreateManual({
    mutation: {
      onSuccess: () => {
        message.success('支出已登记');
        onClose();
        onSuccess();
      },
      onError: showError,
    },
  });

  return (
    <Modal
      title="登记手工支出"
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={mutation.isPending}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(values) => {
          if (mutation.isPending) return;
          mutation.mutate({ data: toDto(values) });
        }}
      >
        <Form.Item
          name="apartmentId"
          label="归属公寓"
          rules={[{ required: true, message: '请选择归属公寓' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="请选择公寓"
            options={apartmentOptions}
          />
        </Form.Item>
        <Form.Item
          name="masterLeaseId"
          label="关联合同（可选）"
          extra="清退损失等可关联合同；无合同时仅归属公寓"
        >
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择拿房合同"
            options={masterLeaseOptions}
          />
        </Form.Item>
        <Form.Item
          name="payee"
          label="收款方"
          rules={[
            { required: true, whitespace: true, message: '请输入收款方' },
          ]}
        >
          <Input maxLength={200} placeholder="如：房东张三 / XX维修公司" />
        </Form.Item>
        <Form.Item
          name="expenseCategory"
          label="支出分类"
          rules={[
            { required: true, whitespace: true, message: '请输入支出分类' },
          ]}
        >
          <AutoComplete
            options={EXPENSE_CATEGORY_SUGGESTIONS}
            placeholder="如：清退损失 / 维修 / 赔偿"
          />
        </Form.Item>
        <Form.Item
          name="amount"
          label="金额"
          rules={[{ required: true, message: '请输入金额' }]}
        >
          <InputNumber min={0.01} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="method"
          label="支付方式"
          extra="登记即完成支出，按发生日期登记一笔付款"
          rules={[{ required: true, message: '请选择支付方式' }]}
        >
          <Select
            placeholder="请选择支付方式"
            options={MANUAL_EXPENSE_METHOD_OPTIONS}
          />
        </Form.Item>
        <Form.Item
          name="occurredDate"
          label="发生日期"
          extra="经营台账按发生月份计入成本"
          rules={[{ required: true, message: '请选择发生日期' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="dueDate"
          label="截止日期"
          rules={[{ required: true, message: '请选择截止日期' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="voucher" label="凭证编号或链接">
          <Input maxLength={2000} />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} maxLength={2000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/**
 * 调整手工支出：携带打开时的版本号拒绝并发覆盖；
 * 金额不能低于已付，错误付款先冲正再调整。
 */
export function ManualExpenseAdjustModal({
  expense,
  open,
  onClose,
  onSuccess,
}: {
  expense: Expense;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<ManualExpenseFormValues & { reason: string }>();

  const apartmentsQuery = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentOptions = (apartmentsQuery.data?.data?.items ?? []).map(
    (apartment) => ({ label: apartment.name, value: apartment.id }),
  );

  const { data: masterLeaseData } = useMasterLeasesControllerList({
    pageSize: 1000,
  });
  const masterLeaseOptions = (masterLeaseData?.data?.items ?? [])
    .filter((ml) => ml.apartmentId === expense.apartmentId)
    .map((ml) => ({
      label: `${ml.apartment?.name ?? ''}（房东：${ml.landlord?.name ?? ''}）`,
      value: ml.id,
    }));

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        apartmentId: expense.apartmentId ?? undefined,
        masterLeaseId: expense.masterLeaseId ?? undefined,
        payee: expense.payee ?? undefined,
        expenseCategory: expense.expenseCategory ?? undefined,
        amount: expense.totalAmount,
        occurredDate: expense.occurredDate
          ? dayjs(expense.occurredDate)
          : dayjs(),
        dueDate: dayjs(expense.dueDate),
        voucher: expense.voucher ?? undefined,
        note: expense.note ?? undefined,
      });
    }
  }, [open]);

  const mutation = useExpensesControllerAdjustManual({
    mutation: {
      onSuccess: () => {
        message.success('调整已保存');
        onClose();
        onSuccess();
      },
      onError: showError,
    },
  });

  return (
    <Modal
      title="调整手工支出"
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={mutation.isPending}
      destroyOnHidden
    >
      {expense.paidAmount > 0 && (
        <div className="ux-note" style={{ marginBottom: 12 }}>
          已付 ¥{expense.paidAmount.toFixed(2)}，调整后金额不能低于已付；
          错误付款请先撤销。
        </div>
      )}
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(values) =>
          mutation.mutate({
            id: expense.id,
            data: {
              ...toDto(values),
              revision: expense.revision,
              reason: values.reason,
            },
          })
        }
      >
        <Form.Item
          name="apartmentId"
          label="归属公寓"
          rules={[{ required: true }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            options={apartmentOptions}
          />
        </Form.Item>
        <Form.Item name="masterLeaseId" label="关联合同（可选）">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            options={masterLeaseOptions}
          />
        </Form.Item>
        <Form.Item
          name="payee"
          label="收款方"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item
          name="expenseCategory"
          label="支出分类"
          rules={[{ required: true, whitespace: true }]}
        >
          <AutoComplete options={EXPENSE_CATEGORY_SUGGESTIONS} />
        </Form.Item>
        <Form.Item name="amount" label="金额" rules={[{ required: true }]}>
          <InputNumber
            min={Math.max(0.01, expense.paidAmount)}
            precision={2}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          name="occurredDate"
          label="发生日期"
          rules={[{ required: true }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="dueDate" label="截止日期" rules={[{ required: true }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="voucher" label="凭证编号或链接">
          <Input maxLength={2000} />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} maxLength={2000} />
        </Form.Item>
        <Form.Item
          name="reason"
          label="调整原因（必填，留痕）"
          rules={[
            { required: true, whitespace: true, message: '请输入调整原因' },
          ]}
        >
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** 支出变更历史表格列 */
const historyColumns: ResizableColumnType<ExpenseAudit>[] = [
  {
    title: '操作',
    dataIndex: 'action',
    width: 100,
    minWidth: 90,
    render: (value: string) =>
      (
        ({
          CREATE: '登记',
          ADJUSTMENT: '调整',
          VOID: '作废',
        }) as Record<string, string>
      )[value] ?? value,
  },
  { title: '原因', dataIndex: 'reason', width: 200, minWidth: 120 },
  {
    title: '时间',
    dataIndex: 'createdAt',
    width: 170,
    minWidth: 140,
    render: formatDateTime,
  },
];

/** 手工支出调整/作废历史，展开查看前后快照 */
export function ExpenseHistoryModal({
  expense,
  open,
  onClose,
}: {
  expense: Expense;
  open: boolean;
  onClose: () => void;
}) {
  const { data, isLoading } = useExpensesControllerHistory(expense.id, {
    query: { enabled: open },
  });
  return (
    <Modal
      title={`支出变更历史 · ${expense.payee ?? ''}`}
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      destroyOnHidden
    >
      <ResizableTable
        rowKey="id"
        size="small"
        loading={isLoading}
        dataSource={data?.data ?? []}
        columns={historyColumns}
        scroll={{ x: 'max-content' }}
        expandable={{
          rowExpandable: (row) => Boolean(row.before || row.after),
          expandedRowRender: (row) => (
            <SnapshotChanges before={row.before} after={row.after} />
          ),
        }}
      />
    </Modal>
  );
}
