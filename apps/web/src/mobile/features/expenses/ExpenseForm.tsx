import { Form, Input, Selector, TextArea, Toast } from 'antd-mobile';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerAdjustManual,
  useExpensesControllerCreateManual,
  useMasterLeasesControllerList,
  type Expense,
  type ManualExpenseDtoMethod,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type ExpenseDraft = {
  apartmentId: string[];
  masterLeaseId: string[];
  payee: string;
  expenseCategory: string;
  amount?: number | null;
  method: ManualExpenseDtoMethod[];
  occurredDate: string;
  dueDate: string;
  voucher: string;
  note: string;
  reason: string;
};

/** 新建或按版本调整手工支出；新建即由后端登记全额付款。 */
export default function ExpenseForm({
  expense,
  open,
  onClose,
  onSaved,
}: {
  expense?: Expense | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<ExpenseDraft>();
  const apartments = useApartmentsControllerListOptions({ pageSize: 100 });
  const leases = useMasterLeasesControllerList({ pageSize: 100 });
  const create = useExpensesControllerCreateManual({
    mutation: {
      onSuccess() {
        Toast.show('支出已登记并完成付款');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const adjust = useExpensesControllerAdjustManual({
    mutation: {
      onSuccess() {
        Toast.show('支出已调整');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const today = new Date().toISOString().slice(0, 10);
  return (
    <FormSheet
      open={open}
      form={form}
      title={expense ? '调整手工支出' : '登记手工支出'}
      submitText={expense ? '保存调整' : '登记并付款'}
      loading={create.isPending || adjust.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          apartmentId: expense?.apartmentId ? [expense.apartmentId] : [],
          masterLeaseId: expense?.masterLeaseId ? [expense.masterLeaseId] : [],
          payee: expense?.payee ?? '',
          expenseCategory: expense?.expenseCategory ?? '',
          amount: expense?.totalAmount,
          method: ['BANK_TRANSFER'],
          occurredDate: expense?.occurredDate?.slice(0, 10) ?? today,
          dueDate: expense?.dueDate.slice(0, 10) ?? today,
          voucher: expense?.voucher ?? '',
          note: expense?.note ?? '',
          reason: '',
        }}
        onFinish={(values: ExpenseDraft) => {
          const data = {
            apartmentId: values.apartmentId[0],
            masterLeaseId: values.masterLeaseId[0] || undefined,
            payee: values.payee.trim(),
            expenseCategory: values.expenseCategory.trim(),
            amount: values.amount ?? 0,
            occurredDate: values.occurredDate,
            dueDate: values.dueDate,
            voucher: values.voucher.trim() || undefined,
            note: values.note.trim() || undefined,
          };
          if (expense)
            adjust.mutate({
              id: expense.id,
              data: {
                ...data,
                revision: expense.revision,
                reason: values.reason.trim(),
              },
            });
          else create.mutate({ data: { ...data, method: values.method[0] } });
        }}
      >
        <Form.Item
          name="apartmentId"
          label="归属公寓"
          rules={[{ required: true }]}
        >
          <Selector
            options={(apartments.data?.data.items ?? []).map((item) => ({
              label: item.name,
              value: item.id,
            }))}
          />
        </Form.Item>
        <Form.Item name="masterLeaseId" label="关联拿房合同（可选）">
          <Selector
            options={(leases.data?.data.items ?? []).map((item) => ({
              label: `${item.apartment.name} · ${item.landlord.name}`,
              value: item.id,
            }))}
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
          <Input maxLength={100} placeholder="维修 / 赔偿 / 中介费等" />
        </Form.Item>
        <Form.Item name="amount" label="金额" rules={[{ required: true }]}>
          <NumberInput min={Math.max(0.01, expense?.paidAmount ?? 0.01)} />
        </Form.Item>
        {!expense && (
          <Form.Item
            name="method"
            label="支付方式"
            rules={[{ required: true }]}
          >
            <Selector
              options={[
                { label: '银行转账', value: 'BANK_TRANSFER' },
                { label: '微信', value: 'WECHAT' },
                { label: '支付宝', value: 'ALIPAY' },
                { label: '现金', value: 'CASH' },
              ]}
            />
          </Form.Item>
        )}
        <Form.Item
          name="occurredDate"
          label="发生日期"
          rules={[{ required: true }]}
        >
          <Input type="date" />
        </Form.Item>
        <Form.Item name="dueDate" label="截止日期" rules={[{ required: true }]}>
          <Input type="date" />
        </Form.Item>
        <Form.Item name="voucher" label="凭证编号或链接">
          <Input maxLength={2000} />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <TextArea rows={2} maxLength={2000} />
        </Form.Item>
        {expense && (
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea rows={3} maxLength={1000} />
          </Form.Item>
        )}
      </Form>
    </FormSheet>
  );
}
