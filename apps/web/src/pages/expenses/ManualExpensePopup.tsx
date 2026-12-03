import { ReceiptOutline } from 'antd-mobile-icons';
import {
  expenseName,
  manualExpenseCategories,
  suggestedExpenseCategory,
  manualExpenseCategory,
  manualExpenseName,
  useApartmentsControllerListOptions,
  useExpensesControllerAdjustManual,
  useExpensesControllerCreateManual,
  type Apartment,
  type Expense,
  type ManualExpenseDto,
  type ManualExpenseDtoExpenseType,
} from '@rental-hub/api-client';
import { amountRule } from '../../lib/amount-rule';
import { Input, Selector, Button, Form, Popup, Toast } from 'antd-mobile';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import PickerField from '../../components/PickerField';
import { useAuth } from '../../auth/AuthContext';
import DateField from '../../components/DateField';
import EntityPicker from '../../components/EntityPicker';
import { getErrorMessage, today } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import { expensePaymentMethods } from './expense-payment-methods';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

type ManualExpenseFields = {
  apartmentId?: string[];
  expenseType?: ManualExpenseDtoExpenseType[];
  expenseCategory: string;
  amount: string;
  method?: NonNullable<ManualExpenseDto['method']>[];
  paid?: string[];
  occurredDate: string;
  note?: string;
  reason?: string;
};

/** 在公寓详情登记支出，或在账务中调整已有支出。 */
export default function ManualExpensePopup({
  visible,
  fixedApartment,
  expense,
  onClose,
  onSaved,
}: {
  visible: boolean;
  fixedApartment?: Pick<Apartment, 'id' | 'name'>;
  expense?: Expense;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { user } = useAuth();
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    {
      query: {
        enabled:
          visible && !fixedApartment && hasPermission(user, 'apartment:view'),
      },
    },
  );
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const create = useExpensesControllerCreateManual({
    mutation: { onSuccess: onSaved, onError },
  });
  const adjust = useExpensesControllerAdjustManual({
    mutation: { onSuccess: onSaved, onError },
  });
  const pending = create.isPending || adjust.isPending;
  const title = expense ? '调整手工支出' : '登记支出';
  const apartmentId = fixedApartment?.id ?? expense?.apartmentId;
  const [form] = Form.useForm();
  const paid = Form.useWatch('paid', form) as string[] | undefined;
  const category = manualExpenseCategory(expense?.expenseType);
  const initialValues = {
    apartmentId: apartmentId ? [apartmentId] : undefined,
    expenseType: category ? [category] : undefined,
    expenseCategory: expense ? expenseName(expense) : '',
    amount: expense ? String(expense.totalAmount) : undefined,
    occurredDate: expense?.occurredDate ?? today(),
    paid: ['unpaid'],
    note: expense?.note ?? '',
  };
  const close = () => {
    if (!pending) onClose();
  };

  /** 提交当前表单，公寓详情入口始终使用该公寓的 ID。 */
  const submit = (values: ManualExpenseFields) => {
    const selectedApartmentId = fixedApartment?.id ?? values.apartmentId?.[0];
    if (pending || !selectedApartmentId) return;
    const note = values.note?.trim();
    const data = {
      apartmentId: selectedApartmentId,
      expenseType:
        values.expenseType?.[0] ??
        suggestedExpenseCategory(values.expenseCategory),
      expenseCategory: manualExpenseName(values.expenseCategory),
      amount: Number(values.amount),
      occurredDate: values.occurredDate,
      ...(note ? { note } : {}),
    };
    if (expense) {
      adjust.mutate({
        id: expense.id,
        data: {
          ...data,
          method: values.method?.[0],
          ...(expense.payee ? { payee: expense.payee } : {}),
          revision: expense.revision,
          reason: values.reason?.trim() ?? '',
        },
      });
    } else {
      create.mutate({
        data: {
          ...data,
          method: values.method?.[0],
          paid: values.paid?.[0] === 'paid',
        },
      });
    }
  };

  return (
    <Popup
      visible={visible}
      onClose={close}
      onMaskClick={close}
      bodyClassName={popupStyles.bottomSheetBody}
      destroyOnClose
    >
      <SheetFormLayout title={title} onClose={!pending ? close : undefined}>
        {visible && (
          <SheetForm
            form={form}
            initialValues={initialValues}
            onFinish={submit}
            submitAction={
              <Button
                size="small"
                color="primary"
                type="submit"
                loading={pending}
                disabled={pending}
              >
                <ReceiptOutline aria-hidden="true" />
                {expense ? '保存调整' : title}
              </Button>
            }
          >
            {fixedApartment ? (
              <Form.Item label="归属公寓">{fixedApartment.name}</Form.Item>
            ) : (
              <Form.Item
                name="apartmentId"
                label="归属公寓"
                rules={[{ required: true }]}
              >
                <EntityPicker
                  title="公寓"
                  placeholder="选择公寓"
                  options={(apartments.data?.data.items ?? []).map((item) => ({
                    label: item.name,
                    value: item.id,
                  }))}
                  loading={apartments.isLoading}
                  error={apartments.error}
                  onRetry={() => void apartments.refetch()}
                />
              </Form.Item>
            )}
            <Form.Item
              name="expenseType"
              label="费用分类"
              rules={[{ required: true }]}
            >
              <PickerField
                title="选择费用类别"
                options={manualExpenseCategories.map((value) => ({
                  value,
                  label: value,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="expenseCategory"
              label="费用名称"
              rules={[{ required: true }]}
            >
              <Input
                className={fieldStyles.fieldInput}
                placeholder="如：装修改造费、保洁费、中介服务费"
              />
            </Form.Item>
            <Form.Item
              name="amount"
              label="金额"
              rules={[amountRule(0.01), { required: true }]}
            >
              <Input
                className={fieldStyles.fieldInput}

                inputMode="decimal"
              />
            </Form.Item>
            {!expense && (
              <Form.Item name="paid" label="付款状态">
                <Selector
                  className={fieldStyles.fieldSelector}
                  options={[
                    { label: '待付款', value: 'unpaid' },
                    {
                      label: '已付款',
                      value: 'paid',
                      disabled: !hasPermission(user, 'disbursement:pay'),
                    },
                  ]}
                  columns={2}
                />
              </Form.Item>
            )}
            {!expense && paid?.[0] === 'paid' && (
              <Form.Item
                name="method"
                label="付款方式"
                rules={[{ required: true }]}
              >
                <Selector
                  className={fieldStyles.fieldSelector}
                  options={expensePaymentMethods}
                  columns={3}
                />
              </Form.Item>
            )}
            <Form.Item
              name="occurredDate"
              label="发生日期"
              rules={[{ required: true }]}
            >
              <DateField />
            </Form.Item>
            <Form.Item name="note" label="备注">
              <Input className={fieldStyles.fieldInput} />
            </Form.Item>
            {expense && (
              <Form.Item
                name="reason"
                label="调整原因"
                rules={[{ required: true }]}
              >
                <Input className={fieldStyles.fieldInput} />
              </Form.Item>
            )}
          </SheetForm>
        )}
      </SheetFormLayout>
    </Popup>
  );
}
