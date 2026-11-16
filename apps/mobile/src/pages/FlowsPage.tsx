import ModuleHeader from '../components/ModuleHeader';
import CardListLoader from '../components/CardListLoader';
import { Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../components/FieldControls';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useDisbursementsControllerReverse,
  usePaymentsControllerReverse,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import Section from '../components/Section';
import { getErrorMessage } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import FlowFilterPanel, { type FlowFilters } from './flows/FlowFilterPanel';
import FlowRecord from './flows/FlowRecord';
import useFlowList, { type FlowKind } from './flows/useFlowList';

/** 查询收支流水并对允许的流水执行整笔冲正。 */
export default function FlowsPage() {
  const { user } = useAuth();
  const canViewPayments = hasPermission(user, 'bill:view');
  const canViewDisbursements = hasPermission(user, 'expense:view');
  const canReversePayments = hasPermission(user, 'bill:manage');
  const canReverseDisbursements = hasPermission(user, 'expense:manage');
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<FlowKind>();
  const [filters, setFilters] = useState<FlowFilters>({});
  const [target, setTarget] = useState<Payment | Disbursement | null>(null);
  const list = useFlowList(
    filters,
    kind,
    canViewPayments,
    canViewDisbursements,
  );
  const reversePayment = usePaymentsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '收款记录已撤销' });
        setTarget(null);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const reverseDisbursement = useDisbursementsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '付款记录已撤销' });
        setTarget(null);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: { note: string }) => {
    if (!target) return;
    if ('lease' in target) {
      reversePayment.mutate({ id: target.id, data: values });
    } else {
      reverseDisbursement.mutate({ id: target.id, data: values });
    }
  };
  const pending = reversePayment.isPending || reverseDisbursement.isPending;

  if (!canViewPayments && !canViewDisbursements) {
    return (
      <div className="page">
        <ModuleHeader module="finance" />
        <Section title="收支流水">
          <p className="empty-hint">当前账号没有查看资金流水的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <ModuleHeader module="finance" />
      <div className="list-content">
        <div className="page-title">
          <span className="metric-label">共 {list.total} 笔</span>
          <div className="inline-actions">
            <Selector<FlowKind>
              options={[
                ...(canViewPayments
                  ? [{ label: '只看收款', value: 'payments' as const }]
                  : []),
                ...(canViewDisbursements
                  ? [{ label: '只看付款', value: 'disbursements' as const }]
                  : []),
              ]}
              value={kind ? [kind] : []}
              onChange={([value]) => setKind(value)}
              showCheckMark={false}
            />
            <FlowFilterPanel filters={filters} onApply={setFilters} />
          </div>
        </div>
        <AsyncContent
          loading={list.loading}
          error={list.error}
          empty={!list.items.length}
          onRetry={() => void list.refetch()}
        >
          <div className="entity-list">
            {list.items.map((item) => (
              <FlowRecord
                key={`${'lease' in item ? 'payments' : 'disbursements'}:${item.id}`}
                item={item}
                canReverse={
                  'lease' in item ? canReversePayments : canReverseDisbursements
                }
                onReverse={() => setTarget(item)}
              />
            ))}
          </div>
        </AsyncContent>
        {!list.loading && !list.error && <CardListLoader query={list.loader} />}
      </div>
      {target && (
        <Popup
          visible
          onClose={() => setTarget(null)}
          onMaskClick={() => setTarget(null)}
          showCloseButton
          bodyClassName="bottom-sheet-body"
          destroyOnClose
        >
          <div className="form-popup">
            <h2 className="popup-title">撤销记录</h2>
            <p className="popup-subtitle">
              系统会保留原记录，并新增一笔同金额的负数记录来抵消它。
            </p>
            <Form
              onFinish={(values: { note: string }) => {
                void Dialog.confirm({
                  content: '确定撤销整笔记录？',
                  confirmText: '撤销记录',
                }).then((confirmed) => {
                  if (confirmed) submit(values);
                });
              }}
              footer={
                <Button
                  block
                  color="danger"
                  type="submit"
                  loading={pending}
                  disabled={pending}
                >
                  确认撤销
                </Button>
              }
            >
              <Form.Item
                name="note"
                label="撤销原因"
                rules={[{ required: true }, { max: 200 }]}
              >
                <Input placeholder="请填写原因" />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      )}
    </div>
  );
}
