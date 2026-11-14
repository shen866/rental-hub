import {
  Button,
  Dialog,
  Form,
  Input,
  Popup,
  Selector,
  Toast,
} from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterLeasesControllerListQueryKey,
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerList,
  useMasterLeasesControllerRenew,
  useMasterLeasesControllerVoid,
  type EscalationStepDto,
  type RenewMasterLeaseDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import {
  businessToday,
  formatDate,
  formatMoney,
  getErrorMessage,
} from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import DateField from '../../components/DateField';
import MasterLeaseTerminationPopup from './MasterLeaseTerminationPopup';
import LandlordDepositSummary from './LandlordDepositSummary';
import MasterLeaseSignPopup from './MasterLeaseSignPopup';
import MasterLeaseEscalationFields from './MasterLeaseEscalationFields';

const rentCycleOptions = [
  { label: '月付', value: 'MONTHLY' },
  { label: '季付', value: 'QUARTERLY' },
  { label: '年付', value: 'YEARLY' },
];
const utilityBillingOptions = [
  { label: '按总表读数', value: 'METERED' },
  { label: '按房东账单', value: 'LANDLORD_BILL' },
];
const masterLeaseStatusLabels: Record<string, string> = {
  DRAFT: '草稿',
  ACTIVE: '履约中',
  EXPIRED: '已到期，占用中',
  TERMINATING: '清退中',
  RENEWED: '已续租',
  TERMINATED: '已终止',
  VOID: '已作废',
};

/** 公寓拿房合同摘要，优先展示当前合同。 */
export default function MasterLeaseCard({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [renewing, setRenewing] = useState(false);
  const [terminating, setTerminating] = useState(false);
  const [signing, setSigning] = useState(false);
  const [renewalEscalations, setRenewalEscalations] = useState<
    EscalationStepDto[]
  >([]);
  const canView = hasPermission(user, 'master_lease:view');
  const canManage = hasPermission(user, 'master_lease:manage');
  const canVoid = hasPermission(user, 'contract:void');
  const canViewLandlords = hasPermission(user, 'landlord:view');
  const query = useMasterLeasesControllerList(
    { apartmentId, pageSize: 20 },
    { query: { enabled: canView } },
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: getMasterLeasesControllerListQueryKey({
        apartmentId,
        pageSize: 20,
      }),
    });
  };
  const activate = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess: refresh,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const voidContract = useMasterLeasesControllerVoid({
    mutation: {
      onSuccess: refresh,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const renew = useMasterLeasesControllerRenew({
    mutation: {
      onSuccess: async () => {
        setRenewing(false);
        await refresh();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const contracts = query.data?.data.items ?? [];
  const hasBlockingContract = contracts.some((item) =>
    ['DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATING'].includes(item.status),
  );
  const current =
    contracts.find((item) => item.status === 'ACTIVE') ??
    contracts.find((item) => item.status === 'EXPIRED') ??
    contracts.find((item) => item.status === 'TERMINATING') ??
    contracts.find((item) => item.status === 'DRAFT') ??
    contracts[0];
  const activeLease = contracts.find((item) => item.status === 'ACTIVE');
  const expiredLease = contracts.find((item) => item.status === 'EXPIRED');
  const terminatingLease = contracts.find(
    (item) => item.status === 'TERMINATING',
  );
  const lifecycleLease = activeLease ?? expiredLease ?? terminatingLease;
  const canActivate =
    current?.status === 'DRAFT' && current.startDate <= businessToday();
  const canRenewOrTerminate =
    current?.status === 'ACTIVE' || current?.status === 'EXPIRED';
  useEffect(() => {
    if (renewing && current) setRenewalEscalations(current.escalations ?? []);
  }, [current, renewing]);
  return (
    <Section
      title="公寓合同信息"
      extra={
        current && (
          <StatusTag
            status={current.status}
            label={masterLeaseStatusLabels[current.status] ?? current.status}
          />
        )
      }
    >
      {!canView ? (
        <p className="empty-hint">当前账号没有查看拿房合同的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!current}
          onRetry={() => void query.refetch()}
        >
          {current && (
            <>
              <DescriptionList
                items={[
                  { label: '房东', value: current.landlord?.name ?? '—' },
                  {
                    label: '拿房租金',
                    value: `${formatMoney(current.rentAmount)} / 期`,
                  },
                  { label: '合同开始', value: formatDate(current.startDate) },
                  { label: '合同结束', value: formatDate(current.endDate) },
                  { label: '付款日', value: `每月 ${current.paymentDay} 日` },
                  {
                    label: '拿房押金',
                    value: formatMoney(current.depositAmount),
                  },
                ]}
              />
              {current.status === 'DRAFT' && (
                <div className="inline-actions">
                  {canManage && !canActivate && (
                    <span className="empty-hint">生效日到达后自动激活</span>
                  )}
                  {canManage && canActivate && (
                    <Button
                      color="primary"
                      loading={activate.isPending}
                      disabled={activate.isPending || voidContract.isPending}
                      onClick={() => activate.mutate({ id: current.id })}
                    >
                      激活合同
                    </Button>
                  )}
                  {canVoid && (
                    <Button
                      color="danger"
                      fill="outline"
                      loading={voidContract.isPending}
                      disabled={activate.isPending || voidContract.isPending}
                      onClick={async () => {
                        if (
                          await Dialog.confirm({
                            content: '确认作废该草稿拿房合同？',
                          })
                        )
                          voidContract.mutate({ id: current.id });
                      }}
                    >
                      作废草稿
                    </Button>
                  )}
                </div>
              )}
              {canRenewOrTerminate && canManage && (
                <div className="inline-actions">
                  <Button size="small" onClick={() => setRenewing(true)}>
                    续租
                  </Button>
                  <Button
                    size="small"
                    color="danger"
                    fill="outline"
                    onClick={() => setTerminating(true)}
                  >
                    退房
                  </Button>
                </div>
              )}
            </>
          )}
        </AsyncContent>
      )}
      {canView && !hasBlockingContract && canManage && canViewLandlords && (
        <Button color="primary" onClick={() => setSigning(true)}>
          签订拿房合同
        </Button>
      )}
      {current && (
        <Popup
          visible={renewing}
          onClose={() => setRenewing(false)}
          onMaskClick={() => setRenewing(false)}
          bodyClassName="bottom-sheet-body"
          showCloseButton
          destroyOnClose
        >
          <div className="form-popup">
            <h2 className="popup-title">续租拿房合同</h2>
            <p className="popup-subtitle">
              续租会创建新合同并结转押金，请确认新租金和合同结束日期。
            </p>
            <Form
              key={current.id}
              initialValues={{
                rentAmount: String(current.rentAmount),
                rentCycle: [current.rentCycle],
                paymentDay: String(current.paymentDay),
                depositAmount: String(current.depositAmount),
                utilityBillingMode: [current.utilityBillingMode ?? 'METERED'],
                waterUnitPrice: String(current.waterUnitPrice ?? ''),
                powerUnitPrice: String(current.powerUnitPrice ?? ''),
              }}
              onFinish={(values: {
                rentAmount: string;
                endDate: string;
                rentCycle: string[];
                paymentDay?: string;
                depositAmount?: string;
                utilityBillingMode: string[];
                waterUnitPrice?: string;
                powerUnitPrice?: string;
              }) => {
                const billingMode = values.utilityBillingMode[0] ?? 'METERED';
                if (
                  billingMode === 'METERED' &&
                  (!Number(values.waterUnitPrice) ||
                    !Number(values.powerUnitPrice))
                ) {
                  Toast.show({
                    icon: 'fail',
                    content: '按总表读数时必须填写水价和电价',
                  });
                  return;
                }
                const data: RenewMasterLeaseDto = {
                  rentAmount: Number(values.rentAmount),
                  endDate: values.endDate,
                  rentCycle: values.rentCycle[0] as NonNullable<
                    RenewMasterLeaseDto['rentCycle']
                  >,
                  utilityBillingMode: billingMode as NonNullable<
                    RenewMasterLeaseDto['utilityBillingMode']
                  >,
                  escalations: renewalEscalations,
                  ...(values.paymentDay
                    ? { paymentDay: Number(values.paymentDay) }
                    : {}),
                  ...(values.depositAmount !== undefined
                    ? { depositAmount: Number(values.depositAmount) }
                    : {}),
                  ...(values.waterUnitPrice
                    ? { waterUnitPrice: Number(values.waterUnitPrice) }
                    : {}),
                  ...(values.powerUnitPrice
                    ? { powerUnitPrice: Number(values.powerUnitPrice) }
                    : {}),
                };
                renew.mutate({ id: current.id, data });
              }}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={renew.isPending}
                  disabled={renew.isPending}
                >
                  确认续租
                </Button>
              }
            >
              <Form.Item
                name="rentAmount"
                label="新周期租金"
                rules={[{ required: true }]}
              >
                <Input type="number" inputMode="decimal" min={1} />
              </Form.Item>
              <Form.Item
                name="endDate"
                label="新合同结束日期"
                rules={[{ required: true }]}
              >
                <DateField />
              </Form.Item>
              <Form.Item name="rentCycle" label="新合同账期">
                <Selector
                  className="mobile-selector"
                  columns={3}
                  options={rentCycleOptions}
                />
              </Form.Item>
              <Form.Item name="paymentDay" label="每月付款日（1–31）">
                <Input type="number" inputMode="numeric" min={1} max={31} />
              </Form.Item>
              <Form.Item name="depositAmount" label="新合同付房东押金">
                <Input type="number" inputMode="decimal" min={0} />
              </Form.Item>
              <Form.Item name="utilityBillingMode" label="水电结算方式">
                <Selector
                  className="mobile-selector"
                  columns={2}
                  options={utilityBillingOptions}
                />
              </Form.Item>
              <Form.Item name="waterUnitPrice" label="总表水价（元/吨）">
                <Input type="number" inputMode="decimal" min={0.01} />
              </Form.Item>
              <Form.Item name="powerUnitPrice" label="总表电价（元/度）">
                <Input type="number" inputMode="decimal" min={0.01} />
              </Form.Item>
              <MasterLeaseEscalationFields
                value={renewalEscalations}
                onChange={setRenewalEscalations}
              />
            </Form>
          </div>
        </Popup>
      )}
      {lifecycleLease && canManage && (
        <MasterLeaseTerminationPopup
          lease={lifecycleLease}
          visible={terminating || lifecycleLease.status === 'TERMINATING'}
          onClose={() => setTerminating(false)}
          canView={canView}
          onSuccess={async () => {
            await refresh();
            await queryClient.invalidateQueries();
          }}
        />
      )}
      {current && canView && (
        <LandlordDepositSummary masterLeaseId={current.id} />
      )}
      <MasterLeaseSignPopup
        apartmentId={apartmentId}
        visible={signing}
        onClose={() => setSigning(false)}
        onSuccess={refresh}
        canViewLandlords={canViewLandlords}
      />
    </Section>
  );
}
