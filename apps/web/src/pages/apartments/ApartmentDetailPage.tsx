import { Card, Empty, Spin, Tabs } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useApartmentsControllerGetById,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag } from '../../components';
import {
  APARTMENT_OPERATION_STATUS,
  APARTMENT_STATUS,
} from '../../constants/enums';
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

/**
 * 公寓详情页：负责加载公寓与拿房合同数据、渲染页头与顶层操作，
 * 三个标签页的具体内容分别由 Overview / Rooms / Meters 子视图承载。
 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    data: apartmentResp,
    isLoading,
    refetch,
  } = useApartmentsControllerGetById(id);
  const apartment =
    apartmentResp?.status === 200 ? apartmentResp.data : undefined;

  const { data: masterLeaseData, isLoading: masterLeasesLoading } =
    useMasterLeasesControllerList({
      apartmentId: id,
      pageSize: 1000,
    });
  const currentMasterLease = (() => {
    const leases = masterLeaseData?.data?.items ?? [];
    return (
      leases.find((lease) => lease.status === 'ACTIVE') ??
      [...leases].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
      null
    );
  })();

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

  const rooms = apartment.rooms ?? [];
  const vacantCount = rooms.filter((room) => room.status === 'VACANT').length;

  return (
    <div>
      <DetailHeader
        avatarText={apartment.name?.[0] ?? '寓'}
        title={apartment.name}
        sub={
          <>
            {apartment.address ?? '暂无地址'} · 共 {apartment.floors ?? '-'} 层
            · {rooms.length} 间房（空置 {vacantCount} 间）
          </>
        }
        tags={
          <>
            <EnumStatusTag map={APARTMENT_STATUS} value={apartment.status} />
            <EnumStatusTag
              map={APARTMENT_OPERATION_STATUS}
              value={apartment.operationStatus}
            />
          </>
        }
        onBack={() => void navigate(-1)}
      />

      <Tabs
        items={[
          {
            key: 'overview',
            label: '概览',
            children: (
              <Spin spinning={masterLeasesLoading && !masterLeaseData}>
                <ApartmentOverviewTab
                  apartment={apartment}
                  currentMasterLease={currentMasterLease}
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
        ]}
      />
    </div>
  );
}
