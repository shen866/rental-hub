import { Selector, Tabs } from 'antd-mobile';
import { useState } from 'react';
import {
  useDepositsControllerList,
  useLandlordDepositsControllerList,
  type Deposit,
  type DepositsControllerListStatus,
  type LandlordDeposit,
  type LandlordDepositsControllerListStatus,
} from '@rental-hub/api-client';
import Pager from '../../components/Pager';
import { ListState, Status } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { date, money, statusText } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

type DepositRecord = Deposit | LandlordDeposit;

/** 分开展示租客与房东押金，分页和状态均由服务端处理。 */
export default function DepositLedger() {
  const can = usePermission();
  const [tab, setTab] = useState('租客押金');
  const [status, setStatus] = useState<string[]>([]);
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const tenants = useDepositsControllerList(
    {
      page,
      pageSize,
      status: status[0] as DepositsControllerListStatus | undefined,
    },
    { query: { enabled: tab === '租客押金' && can(PERMISSIONS.depositView) } },
  );
  const landlords = useLandlordDepositsControllerList(
    {
      page,
      pageSize,
      status: status[0] as LandlordDepositsControllerListStatus | undefined,
    },
    { query: { enabled: tab === '房东押金' && can(PERMISSIONS.depositView) } },
  );
  const active = tab === '租客押金' ? tenants : landlords;
  const items = (active.data?.data.items ?? []) as DepositRecord[];
  return (
    <section>
      <Tabs
        className="soft-tabs"
        activeKey={tab}
        onChange={(key) => {
          setTab(key);
          resetPage();
        }}
      >
        <Tabs.Tab title="租客押金" key="租客押金" />
        <Tabs.Tab title="房东押金" key="房东押金" />
      </Tabs>
      <Selector
        options={[
          { label: '全部状态', value: '' },
          { label: '待收/待付', value: 'PENDING' },
          { label: '持有中', value: 'HELD' },
          { label: '已结清', value: 'SETTLED' },
        ]}
        value={status}
        onChange={(value) => {
          setStatus(value);
          resetPage();
        }}
      />
      <ListState
        loading={active.isLoading}
        error={active.error}
        empty={!items.length}
        onRetry={() => void active.refetch()}
      />
      {items.map((deposit) => (
        <div className="ledger-row" key={deposit.id}>
          <div>
            <span>
              {'lease' in deposit
                ? `${deposit.lease.tenant.name} · ${deposit.lease.room.apartment.name} ${deposit.lease.room.roomNo}`
                : `${deposit.masterLease.landlord.name} · ${deposit.masterLease.apartment.name}`}
              <small>
                {'lease' in deposit ? deposit.type : '房东押金'} ·{' '}
                {date(deposit.createdAt)} · 约定 {money(deposit.amount)}
              </small>
            </span>
            <Status>{statusText(deposit.status)}</Status>
          </div>
          <b>
            {money(
              deposit.paidAmount -
                deposit.deductedAmount -
                deposit.refundedAmount,
            )}
          </b>
          <small>
            已收/付 {money(deposit.paidAmount)} · 扣减{' '}
            {money(deposit.deductedAmount)} · 已退/回收{' '}
            {money(deposit.refundedAmount)}
          </small>
        </div>
      ))}
      <Pager
        page={page}
        pageSize={pageSize}
        total={active.data?.data.total ?? 0}
        onChange={setPage}
      />
    </section>
  );
}
