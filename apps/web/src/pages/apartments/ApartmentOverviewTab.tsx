import { Button, Descriptions, Space } from 'antd';
import type { Apartment, MasterLease } from '@rental-hub/api-client';
import { EnumStatusTag } from '../../components';
import { LEASE_STATUS } from '../../constants/enums';
import { formatDate } from '../../lib/format';

interface ApartmentOverviewTabProps {
  apartment: Apartment;
  currentMasterLease: MasterLease | null;
  /** 未签约时的签约入口（弹窗由父级承载） */
  onSign?: () => void;
  /** 查看当前拿房合同：切换到父级的合同页签 */
  onViewLease?: () => void;
}

/** 公寓详情「概览」标签页：纯展示，无数据请求与副作用 */
export default function ApartmentOverviewTab({
  apartment,
  currentMasterLease,
  onSign,
  onViewLease,
}: ApartmentOverviewTabProps) {
  const rooms = apartment.rooms ?? [];
  const vacantCount = rooms.filter((room) => room.status === 'VACANT').length;

  return (
    <Descriptions column={{ xs: 1, sm: 2, md: 3 }}>
      <Descriptions.Item label="名称">
        {apartment.name ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="地址">
        {apartment.address ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="楼层数">
        {apartment.floors ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="房间数">{rooms.length}</Descriptions.Item>
      <Descriptions.Item label="空置数">{vacantCount}</Descriptions.Item>
      <Descriptions.Item label="当前拿房合同">
        {currentMasterLease ? (
          <Space size={4}>
            <Button
              type="link"
              size="small"
              style={{ padding: 0 }}
              onClick={onViewLease}
            >
              {currentMasterLease.landlord?.name ?? '-'}
            </Button>
            <EnumStatusTag
              map={LEASE_STATUS}
              value={currentMasterLease.status}
            />
          </Space>
        ) : (
          <Button
            type="link"
            size="small"
            style={{ padding: 0 }}
            onClick={onSign}
          >
            未签约，去签约
          </Button>
        )}
      </Descriptions.Item>
      <Descriptions.Item label="创建时间">
        {formatDate(apartment.createdAt)}
      </Descriptions.Item>
    </Descriptions>
  );
}
