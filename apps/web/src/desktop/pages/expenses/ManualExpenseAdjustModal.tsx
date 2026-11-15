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
import dayjs from 'dayjs';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerAdjustManual,
  useMasterLeasesControllerList,
  type Expense,
} from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { useErrorMessage } from '../../lib/http';
import {
  EXPENSE_CATEGORY_SUGGESTIONS,
  toDto,
  type ManualExpenseFormValues,
} from './manual-expense-form';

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
