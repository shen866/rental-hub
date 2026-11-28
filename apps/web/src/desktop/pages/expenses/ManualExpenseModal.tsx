import { usePermission } from '../../auth/AuthContext';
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
  manualExpenseCategories,
  suggestedExpenseCategory,
  useApartmentsControllerListOptions,
  useExpensesControllerCreateManual,
} from '@rental-hub/api-client';
import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { useErrorMessage } from '../../lib/http';
import {
  expenseNameOptions,
  toDto,
  type ManualExpenseFormValues,
  type ManualExpenseInitial,
} from './manual-expense-form';

/**
 * 手工经营支出登记（清退、维修、赔偿等）按公寓归集；
 * 支出按发生月份计入经营台账，可登记待付款或已付款。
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
  const canPay = usePermission()('disbursement:pay');
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<ManualExpenseFormValues>();

  const apartmentsQuery = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentOptions = (apartmentsQuery.data?.data?.items ?? []).map(
    (apartment) => ({ label: apartment.name, value: apartment.id }),
  );

  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue({
        apartmentId: initial?.apartmentId,
        payee: initial?.payee,
        expenseCategory: initial?.expenseCategory,
        expenseType: initial?.expenseCategory
          ? suggestedExpenseCategory(initial.expenseCategory)
          : undefined,
        amount: initial?.amount,
        method: 'BANK_TRANSFER',
        paid: false,
        occurredDate: dayjs(),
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
          name="payee"
          label="收款方"
          rules={[
            { required: true, whitespace: true, message: '请输入收款方' },
          ]}
        >
          <Input maxLength={200} placeholder="如：房东张三 / XX维修公司" />
        </Form.Item>
        <Form.Item
          name="expenseType"
          label="费用分类"
          rules={[{ required: true }]}
        >
          <Select
            options={manualExpenseCategories
              .filter((value) => value !== '水电费用')
              .map((value) => ({
                value,
                label: value,
              }))}
          />
        </Form.Item>
        <Form.Item
          name="expenseCategory"
          label="费用名称"
          rules={[
            { required: true, whitespace: true, message: '请输入费用名称' },
          ]}
        >
          <AutoComplete
            options={expenseNameOptions.filter(
              ({ value }) => suggestedExpenseCategory(value) !== '水电费用',
            )}
            placeholder="如：清退损失 / 维修费 / 赔偿款"
          />
        </Form.Item>
        <Form.Item
          name="amount"
          label="金额"
          rules={[{ required: true, message: '请输入金额' }]}
        >
          <InputNumber min={0.01} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="paid" label="付款状态" rules={[{ required: true }]}>
          <Select
            options={[
              { label: '待付款', value: false },
              { label: '已付款', value: true, disabled: !canPay },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="method"
          label="支付方式（已付款时）"
          rules={[{ required: true, message: '请选择支付方式' }]}
        >
          <Select
            placeholder="请选择支付方式"
            options={enumOptions(PAYMENT_METHOD)}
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
      </Form>
    </Modal>
  );
}
