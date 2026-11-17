import { Button, Form, Popup, Toast } from 'antd-mobile';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerAdjustManual,
  useExpensesControllerCreateManual,
  useMasterLeasesControllerList,
  type Apartment,
  type Expense,
  type ManualExpenseDto,
  type ManualExpenseDtoExpenseType,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import DateField from '../../components/DateField';
import EntityPicker from '../../components/EntityPicker';
import { Input, Selector } from '../../components/FieldControls';
import { getErrorMessage, today } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import popupStyles from '../../styles/popup.module.css';
import { expensePaymentMethods } from './expense-payment-methods';

type ManualExpenseFields = {
  apartmentId?: string[];
  masterLeaseId?: string[];
  expenseType?: ManualExpenseDtoExpenseType[];
  expenseCategory: string;
  amount: string;
  method?: NonNullable<ManualExpenseDto['method']>[];
  paid?: string[];
  occurredDate: string;
  note?: string;
  reason?: string;
};

const expenseTypes: ManualExpenseDtoExpenseType[] = [
  '装修改造',
  '卫生清洁',
  '商务活动',
  '其他',
];

/** 在公寓详情或账务中登记支出，也支持在账务中调整已有支出。 */
export default function ManualExpensePopup({
  visible,
  fixedApartment,
  initialApartmentId,
  expense,
  onClose,
  onSaved,
}: {
  visible: boolean;
  fixedApartment?: Pick<Apartment, 'id' | 'name'>;
  initialApartmentId?: string;
  expense?: Expense;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { user } = useAuth();
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    {
      query: {
        enabled:
          visible && !fixedApartment && hasPermission(user, 'apartment:view'),
      },
    },
  );
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: 1000, apartmentId: fixedApartment?.id },
    { query: { enabled: visible && canViewMasterLeases } },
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
  const apartmentId =
    fixedApartment?.id ?? expense?.apartmentId ?? initialApartmentId;
  const initialValues = {
    apartmentId: apartmentId ? [apartmentId] : undefined,
    masterLeaseId: expense?.masterLeaseId ? [expense.masterLeaseId] : undefined,
    expenseType: [expense?.expenseType ?? '其他'],
    expenseCategory: expense?.expenseCategory ?? '',
    amount: expense ? String(expense.totalAmount) : undefined,
    method: expense ? ['OTHER'] : undefined,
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
    const masterLeaseId = values.masterLeaseId?.[0];
    const note = values.note?.trim();
    const data = {
      apartmentId: selectedApartmentId,
      ...(masterLeaseId ? { masterLeaseId } : {}),
      expenseType: values.expenseType?.[0] ?? ('其他' as const),
      expenseCategory: values.expenseCategory.trim(),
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
          method: values.method?.[0] ?? 'OTHER',
          paid: values.paid?.[0] !== 'unpaid',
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
      showCloseButton={!pending}
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>{title}</h2>
        {visible && (
          <Form
            initialValues={initialValues}
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={pending}
                disabled={pending}
              >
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
            {canViewMasterLeases && (
              <Form.Item name="masterLeaseId" label="关联拿房合同">
                <EntityPicker
                  title="拿房合同"
                  placeholder="选择合同"
                  options={(masterLeases.data?.data.items ?? []).map(
                    (item) => ({
                      label: `${item.apartment?.name ?? '未知公寓'} · ${item.landlord?.name ?? '未知房东'}`,
                      value: item.id,
                    }),
                  )}
                  loading={masterLeases.isLoading}
                  error={masterLeases.error}
                  onRetry={() => void masterLeases.refetch()}
                />
              </Form.Item>
            )}
            <Form.Item
              name="expenseType"
              label="支出类型"
              rules={[{ required: true }]}
            >
              <Selector
                options={expenseTypes.map((value) => ({ value, label: value }))}
                columns={2}
              />
            </Form.Item>
            <Form.Item
              name="expenseCategory"
              label="支出类目"
              rules={[{ required: true }]}
            >
              <Input placeholder="如：装修材料、家具、人工费、中介费" />
            </Form.Item>
            <Form.Item name="amount" label="金额" rules={[{ required: true }]}>
              <Input type="number" inputMode="decimal" />
            </Form.Item>
            {!expense && (
              <Form.Item name="paid" label="付款状态">
                <Selector
                  options={[
                    { label: '待付款', value: 'unpaid' },
                    { label: '已付款', value: 'paid' },
                  ]}
                  columns={2}
                />
              </Form.Item>
            )}
            <Form.Item name="method" label="付款方式（已付款时）">
              <Selector options={expensePaymentMethods} columns={3} />
            </Form.Item>
            <Form.Item
              name="occurredDate"
              label="发生日期"
              rules={[{ required: true }]}
            >
              <DateField />
            </Form.Item>
            <Form.Item name="note" label="备注">
              <Input />
            </Form.Item>
            {expense && (
              <Form.Item
                name="reason"
                label="调整原因"
                rules={[{ required: true }]}
              >
                <Input />
              </Form.Item>
            )}
          </Form>
        )}
      </div>
    </Popup>
  );
}
