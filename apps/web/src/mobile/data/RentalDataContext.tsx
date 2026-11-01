import { createContext, useContext, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerList,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useBillsControllerPendingByLease,
  useBillsControllerPendingSummary,
  useCheckoutsControllerList,
  useLeasesControllerList,
  useLedgerControllerOverview,
  useMeterReadingsControllerListTasks,
  useRoomsControllerListOptions,
  useTenantsControllerList,
  type Bill,
  type Lease,
  type LedgerOverviewResponseDto,
} from '@rental-hub/api-client';
import { PERMISSIONS, usePermission } from '../auth/permissions';
import { outstanding } from '../lib/bills';

type LedgerOverview = Omit<LedgerOverviewResponseDto, 'vacancyCost'> & {
  vacancyCost: number | null;
  writeOffLoss: number;
};

const PAGE_SIZE = 1000;
const period = new Date().toISOString().slice(0, 7);

type RentalData = ReturnType<typeof useRentalQueries>;
const RentalContext = createContext<RentalData | null>(null);

/** 聚合高频业务查询，页面只消费真实 API 数据。 */
function useRentalQueries() {
  const queryClient = useQueryClient();
  const can = usePermission();
  const apartments = useApartmentsControllerList(
    { pageSize: PAGE_SIZE },
    { query: { enabled: can(PERMISSIONS.apartmentView) } },
  );
  const leases = useLeasesControllerList(
    { pageSize: PAGE_SIZE },
    { query: { enabled: can(PERMISSIONS.leaseView) } },
  );
  const bills = useBillsControllerList(
    { pageSize: PAGE_SIZE },
    { query: { enabled: can(PERMISSIONS.billView) } },
  );
  const pendingByLease = useBillsControllerPendingByLease({
    query: { enabled: can(PERMISSIONS.billView) },
  });
  const overview = useLedgerControllerOverview(
    { period },
    { query: { enabled: can(PERMISSIONS.ledgerView) } },
  );
  const pending = useBillsControllerPendingSummary({
    query: { enabled: can(PERMISSIONS.billView) },
  });
  const overdue = useBillsControllerOverdueSummary({
    query: { enabled: can(PERMISSIONS.billView) },
  });
  const readings = useMeterReadingsControllerListTasks(
    { pageSize: PAGE_SIZE },
    { query: { enabled: can(PERMISSIONS.billView) } },
  );
  const checkouts = useCheckoutsControllerList(
    { pageSize: PAGE_SIZE },
    { query: { enabled: can(PERMISSIONS.leaseView) } },
  );
  const vacantRooms = useRoomsControllerListOptions(
    { pageSize: PAGE_SIZE, status: 'VACANT' },
    { query: { enabled: can(PERMISSIONS.leaseManage) } },
  );
  const tenants = useTenantsControllerList(
    { pageSize: PAGE_SIZE },
    { query: { enabled: can(PERMISSIONS.leaseView) } },
  );
  const refresh = () => queryClient.invalidateQueries();
  return {
    apartments: apartments.data?.data.items ?? [],
    leases: leases.data?.data.items ?? [],
    bills: bills.data?.data.items ?? [],
    readings: readings.data?.data.items ?? [],
    checkouts: checkouts.data?.data.items ?? [],
    vacantRooms: vacantRooms.data?.data.items ?? [],
    tenants: tenants.data?.data.items ?? [],
    pendingByLease: pendingByLease.data?.data ?? [],
    overview: (overview.data?.data as LedgerOverview | undefined) ?? null,
    pending: pending.data?.data ?? null,
    overdue,
    loading:
      apartments.isLoading ||
      leases.isLoading ||
      bills.isLoading ||
      overview.isLoading,
    error: apartments.error ?? leases.error ?? bills.error ?? overview.error,
    readingsError: readings.error,
    checkoutsError: checkouts.error,
    tenantsError: tenants.error,
    optionsError: vacantRooms.error ?? tenants.error,
    retry: refresh,
    refresh,
  };
}

export function RentalDataProvider({ children }: { children: ReactNode }) {
  const value = useRentalQueries();
  return (
    <RentalContext.Provider value={value}>{children}</RentalContext.Provider>
  );
}

export function useRentalData() {
  const value = useContext(RentalContext);
  if (!value) throw new Error('useRentalData 必须在 RentalDataProvider 内使用');
  return value;
}

export {
  findLeaseCollectibleBill,
  isBillCollectible,
  outstanding,
} from '../lib/bills';

export function leaseStatus(lease: Lease) {
  if (lease.status === 'ACTIVE' && lease.endDate) {
    const days = Math.ceil(
      (new Date(lease.endDate).getTime() - Date.now()) / 86400000,
    );
    if (days <= 30) return '即将到期';
  }
  return (
    (
      {
        ACTIVE: '履约中',
        PENDING_PAYMENT: '待首款',
        DRAFT: '草稿',
        TERMINATING: '退租中',
        TERMINATED: '已退租',
        TERMINATED_EARLY: '提前终止',
        EXPIRED: '已到期',
        RENEWED: '已续租',
        VOID: '已作废',
      } as Record<string, string>
    )[lease.status] ?? lease.status
  );
}

export function billStatus(
  bill: Pick<Bill, 'confirmedAmount' | 'paidAmount' | 'status' | 'dueDate'>,
) {
  if (
    bill.dueDate &&
    new Date(bill.dueDate) < new Date() &&
    outstanding(bill) > 0
  )
    return '逾期';
  return (
    (
      {
        UNPAID: '待收',
        PARTIAL: '部分收款',
        PENDING: '待抄表',
        UNVERIFIED: '待核实',
        PAID: '已结清',
        VOID: '已作废',
        WRITTEN_OFF: '已核销',
        REFUND_PENDING: '待退付',
      } as Record<string, string>
    )[bill.status] ?? bill.status
  );
}
