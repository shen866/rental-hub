import { usePermission } from '../../auth/AuthContext';
import { Descriptions, Space } from 'antd';
import { Link } from 'react-router-dom';
import type { Apartment, MasterLease } from '@rental-hub/api-client';
import { EnumStatusTag } from '../../components';
import { LEASE_STATUS } from '../../constants/enums';
import { formatDate } from '../../lib/format';

interface ApartmentOverviewTabProps {
  apartment: Apartment;
  currentMasterLease: MasterLease | null;
}

/** 公寓详情「概览」标签页：纯展示，无数据请求与副作用 */
export default function ApartmentOverviewTab({
  apartment,
  currentMasterLease,
}: ApartmentOverviewTabProps) {
  const rooms = apartment.rooms ?? [];
  const has = usePermission();
  const vacantCount = rooms.filter((room) => room.status === 'VACANT').length;

  return (
    <Descriptions column={3}>
      <Descriptions.Item label="名称">
        {apartment.name ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="地址">
        {apartment.address ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="房间数">{rooms.length}</Descriptions.Item>
      <Descriptions.Item label="空置数">{vacantCount}</Descriptions.Item>
      {apartment.landlordContact && (
        <Descriptions.Item label="业主联系">
          {apartment.landlordContact.name} · {apartment.landlordContact.phone}
        </Descriptions.Item>
      )}
      {has('master_lease:view') && (
        <Descriptions.Item label="当前拿房合同">
          {currentMasterLease ? (
            <Space size={4}>
              <Link to={`/master-leases/${currentMasterLease.id}`}>
                {currentMasterLease.landlord?.name ?? '-'}
              </Link>
              <EnumStatusTag
                map={LEASE_STATUS}
                value={currentMasterLease.status}
              />
            </Space>
          ) : (
            <Link to="/master-leases">未签约，去签约</Link>
          )}
        </Descriptions.Item>
      )}
      <Descriptions.Item label="创建时间">
        {formatDate(apartment.createdAt)}
      </Descriptions.Item>
    </Descriptions>
  );
}
