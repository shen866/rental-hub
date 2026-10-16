import { Button, Card, Empty, Select, Space, Spin, Tabs } from 'antd';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag } from '../../components';
import {
  APARTMENT_OPERATION_STATUS,
  APARTMENT_STATUS,
  LEASE_STATUS,
} from '../../constants/enums';
import { formatDate } from '../../lib/format';
import { MasterLeaseOverviewTab } from '../master-leases/MasterLeaseOverviewTab';
import { SignMasterLeaseModal } from '../master-leases/SignMasterLeaseModal';
import { DepositTab } from '../master-leases/tabs/DepositTab';
import { ExpensesTab } from '../master-leases/tabs/ExpensesTab';
import { MeterReadingTab } from '../master-leases/tabs/MeterReadingTab';
import ApartmentActions from './ApartmentActions';
import ApartmentMetersTab from './ApartmentMetersTab';
import ApartmentOverviewTab from './ApartmentOverviewTab';
import ApartmentRoomsTab from './ApartmentRoomsTab';

/** 允许编辑房间 / 新增表计的公寓状态 */
const ROOM_EDITABLE_STATUSES = [
  'DRAFT',
  'PENDING_DELIVERY',
  'DELIVERY_OVERDUE',
  'DELIVERED',
];

/** 拿房合同相关页签（依赖合同数据，无合同时展示空状态） */
const LEASE_TAB_KEYS = ['lease', 'deposit', 'meter-reading', 'expenses'];

/** 该公寓暂无拿房合同时的合同类页签空状态 */
function NoLeaseEmpty({ onSign }: { onSign: () => void }) {
  return (
    <Empty description="该公寓暂无拿房合同">
      <Button type="primary" onClick={onSign}>
        去签约
      </Button>
    </Empty>
  );
}

/**
 * 公寓详情页：公寓概览/房间/表计与拿房合同（概览/押金/总表抄表/应付记录）合并工作台。
 * 合同类页签作用于所选合同，多份合同时可在页签栏右侧切换；
 * 深链：/apartments/:id?tab=lease 直接打开合同页签。
 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [signOpen, setSignOpen] = useState(false);
  /** 手动选中的合同（缺省取当前生效/最近一份） */
  const [selectedLeaseId, setSelectedLeaseId] = useState<string | null>(null);

  const activeTab = searchParams.get('tab') ?? 'overview';
  const switchTab = (key: string) => {
    const next = new URLSearchParams(searchParams);
    if (key === 'overview') {
      next.delete('tab');
    } else {
      next.set('tab', key);
    }
    setSearchParams(next, { replace: true });
  };

  const {
    data: apartmentResp,
    isLoading,
    refetch,
  } = useApartmentsControllerGetById(id);
  const apartment =
    apartmentResp?.status === 200 ? apartmentResp.data : undefined;

  const {
    data: masterLeaseData,
    isLoading: masterLeasesLoading,
    refetch: refetchMasterLeases,
  } = useMasterLeasesControllerList({
    apartmentId: id,
    pageSize: 1000,
  });
  const leases = masterLeaseData?.data?.items ?? [];
  const currentMasterLease = (() => {
    return (
      leases.find((lease) => lease.status === 'ACTIVE') ??
      [...leases].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
      null
    );
  })();
  const activeLeaseId = selectedLeaseId ?? currentMasterLease?.id ?? null;
  const selectedLease =
    activeLeaseId !== null
      ? (leases.find((lease) => lease.id === activeLeaseId) ?? null)
      : null;

  const isLeaseTab = LEASE_TAB_KEYS.includes(activeTab);

  const canEditRooms = apartment
    ? ROOM_EDITABLE_STATUSES.includes(apartment.status)
    : false;

  if (isLoading && !apartment) {
    return <Spin style={{ display: 'block', margin: '120px auto' }} />;
  }
  if (!apartment) {
    return (
      <Card>
        <Empty description="公寓不存在或已被删除" />
      </Card>
    );
  }

  return (
    <div>
      <DetailHeader
        avatarText={apartment.name?.[0] ?? '寓'}
        title={apartment.name}
        tags={
          <>
            <EnumStatusTag map={APARTMENT_STATUS} value={apartment.status} />
            <EnumStatusTag
              map={APARTMENT_OPERATION_STATUS}
              value={apartment.operationStatus}
            />
          </>
        }
        actions={
          <ApartmentActions
            apartment={apartment}
            onDeleted={() => void navigate('/apartments')}
          />
        }
        onBack={() => void navigate(-1)}
      />

      <Tabs
        activeKey={activeTab}
        onChange={switchTab}
        tabBarExtraContent={
          isLeaseTab && leases.length > 1 ? (
            <Space size={8}>
              <span>拿房合同</span>
              <Select
                value={activeLeaseId ?? undefined}
                onChange={(leaseId) => setSelectedLeaseId(leaseId)}
                style={{ width: 260 }}
                options={leases.map((lease) => ({
                  value: lease.id,
                  label: (
                    <Space size={4}>
                      {`${formatDate(lease.startDate)} ~ ${formatDate(lease.endDate)}`}
                      <EnumStatusTag map={LEASE_STATUS} value={lease.status} />
                    </Space>
                  ),
                }))}
              />
            </Space>
          ) : undefined
        }
        items={[
          {
            key: 'overview',
            label: '概览',
            children: (
              <Spin spinning={masterLeasesLoading && !masterLeaseData}>
                <ApartmentOverviewTab
                  apartment={apartment}
                  currentMasterLease={currentMasterLease}
                  onSign={() => setSignOpen(true)}
                  onViewLease={() => {
                    setSelectedLeaseId(null);
                    switchTab('lease');
                  }}
                />
              </Spin>
            ),
          },
          {
            key: 'rooms',
            label: '房间',
            children: (
              <ApartmentRoomsTab
                apartment={apartment}
                canEdit={canEditRooms}
                onChanged={() => void refetch()}
              />
            ),
          },
          {
            key: 'meters',
            label: '表计',
            children: (
              <ApartmentMetersTab
                apartment={apartment}
                canEdit={canEditRooms}
              />
            ),
          },
          {
            key: 'lease',
            label: '拿房合同',
            children: activeLeaseId ? (
              <MasterLeaseOverviewTab
                leaseId={activeLeaseId}
                onChanged={() => void refetchMasterLeases()}
              />
            ) : (
              <NoLeaseEmpty onSign={() => setSignOpen(true)} />
            ),
          },
          {
            key: 'deposit',
            label: '押金',
            children: activeLeaseId ? (
              <DepositTab masterLeaseId={activeLeaseId} />
            ) : (
              <NoLeaseEmpty onSign={() => setSignOpen(true)} />
            ),
          },
          {
            key: 'meter-reading',
            label: '总表抄表',
            children: !activeLeaseId ? (
              <NoLeaseEmpty onSign={() => setSignOpen(true)} />
            ) : selectedLease &&
              selectedLease.utilityBillingMode !== 'LANDLORD_BILL' ? (
              <MeterReadingTab masterLeaseId={activeLeaseId} />
            ) : (
              <Empty description="该合同为房东直缴，无需抄表；水电在「应付记录」中按房东账单录入" />
            ),
          },
          {
            key: 'expenses',
            label: '应付记录',
            children: activeLeaseId ? (
              <ExpensesTab
                masterLeaseId={activeLeaseId}
                utilityBillingMode={selectedLease?.utilityBillingMode}
              />
            ) : (
              <NoLeaseEmpty onSign={() => setSignOpen(true)} />
            ),
          },
        ]}
      />

      <SignMasterLeaseModal
        open={signOpen}
        apartment={apartment}
        onClose={() => setSignOpen(false)}
        onSigned={(leaseId) => {
          setSelectedLeaseId(leaseId);
          switchTab('lease');
          void queryClient.invalidateQueries({
            queryKey: ['/api/v1/staff/master-leases'],
          });
        }}
      />
    </div>
  );
}
