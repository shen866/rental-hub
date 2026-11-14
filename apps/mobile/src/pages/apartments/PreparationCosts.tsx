import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  expensesControllerCreateManual,
  useExpensesControllerList,
} from '@rental-hub/api-client';
import type { ManualExpenseDtoMethod } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DateField from '../../components/DateField';
import Section from '../../components/Section';
import {
  formatDate,
  formatMoney,
  getErrorMessage,
  today,
} from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

interface CostForm {
  payee: string;
  expenseCategory: string;
  amount: string;
  occurredDate: string;
  method: ManualExpenseDtoMethod[];
  note?: string;
}

/** 筹备期装修成本列表与手工支出录入。 */
export default function PreparationCosts({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const [visible, setVisible] = useState(false);
  const { user } = useAuth();
  const canView = hasPermission(user, 'expense:view');
  const canManage = hasPermission(user, 'expense:manage');
  const queryClient = useQueryClient();
  const query = useExpensesControllerList(
    { apartmentId, pageSize: 100 },
    { query: { enabled: canView } },
  );
  const mutation = useMutation({
    mutationFn: (data: Parameters<typeof expensesControllerCreateManual>[0]) =>
      expensesControllerCreateManual(data),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '成本已记录' });
      setVisible(false);
      await queryClient.invalidateQueries({
        queryKey: ['/api/v1/staff/expenses'],
      });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const costs = query.data?.data.items ?? [];
  const total = costs.reduce((sum, item) => sum + item.totalAmount, 0);
  const summaryUnavailable = query.isLoading || query.isError;
  const submit = (values: CostForm) => {
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      Toast.show('请输入有效金额');
      return;
    }
    void mutation.mutateAsync({
      apartmentId,
      payee: values.payee,
      expenseCategory: values.expenseCategory,
      amount,
      occurredDate: values.occurredDate,
      dueDate: values.occurredDate,
      method: values.method[0],
      note: values.note,
    });
  };

  if (!canView && !canManage) return null;

  return (
    <Section
      title="前期成本记录"
      extra={
        canManage && (
          <Button
            size="small"
            color="primary"
            fill="none"
            onClick={() => setVisible(true)}
          >
            <AddOutline /> 录入
          </Button>
        )
      }
    >
      {canView && (
        <>
          <div className="entity-metrics entity-metrics-with-feature">
            <div className="metric metric-feature">
              <span className="metric-label">累计成本</span>
              <strong className="metric-value large">
                {summaryUnavailable ? '—' : formatMoney(total)}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">记录数</span>
              <strong className="metric-value">
                {summaryUnavailable ? '—' : `${costs.length} 笔`}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">当前阶段</span>
              <strong className="metric-value">筹备中</strong>
            </div>
          </div>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!costs.length}
            onRetry={() => void query.refetch()}
          >
            <div className="record-list">
              {costs.map((item) => (
                <div className="record-row" key={item.id}>
                  <div className="record-row-main">
                    <div>
                      <div className="record-row-title">
                        {item.expenseCategory ?? '支出'}
                      </div>
                      <div className="record-row-description">
                        {item.payee ?? '—'} · {formatDate(item.occurredDate)}
                      </div>
                    </div>
                    <span className="record-row-amount">
                      {formatMoney(item.totalAmount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </AsyncContent>
        </>
      )}
      {canManage && (
        <Popup
          visible={visible}
          onMaskClick={() => setVisible(false)}
          onClose={() => setVisible(false)}
          bodyClassName="bottom-sheet-body"
          showCloseButton
          destroyOnClose
        >
          <div className="form-popup">
            <h2 className="popup-title">录入装修成本</h2>
            <Form
              initialValues={{
                expenseCategory: '装修改造',
                occurredDate: today(),
                method: ['BANK_TRANSFER'],
              }}
              onFinish={submit}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={mutation.isPending}
                  disabled={mutation.isPending}
                >
                  保存记录
                </Button>
              }
            >
              <Form.Item
                name="expenseCategory"
                label="成本类别"
                rules={[{ required: true, message: '请输入成本类别' }]}
              >
                <Input placeholder="如：装修改造" />
              </Form.Item>
              <Form.Item
                name="payee"
                label="收款方"
                rules={[{ required: true, message: '请输入收款方' }]}
              >
                <Input placeholder="施工方或供应商" />
              </Form.Item>
              <Form.Item
                name="amount"
                label="金额（元）"
                rules={[{ required: true, message: '请输入金额' }]}
              >
                <Input type="number" inputMode="decimal" placeholder="0.00" />
              </Form.Item>
              <Form.Item
                name="occurredDate"
                label="发生日期"
                rules={[{ required: true }]}
              >
                <DateField />
              </Form.Item>
              <Form.Item name="method" label="支付方式">
                <Selector
                  className="mobile-selector"
                  options={Object.entries(paymentMethodLabels).map(
                    ([value, label]) => ({ value, label }),
                  )}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <Input placeholder="可选" />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      )}
    </Section>
  );
}
