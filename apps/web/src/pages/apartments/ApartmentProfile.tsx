import { Tag } from 'antd-mobile';
import type { Apartment } from '@rental-hub/api-client';
import type { ReactNode } from 'react';
import { mobileStatusColor } from '../../lib/status-color';
import { apartmentStatusLabels } from '../../lib/labels';
import statusStyles from '../../styles/status-tag.module.css';
import styles from './ApartmentProfile.module.css';

/** 在概览卡片标题展示公寓名称和状态，下一行显示地址与房间数。 */
export default function ApartmentProfile({
  apartment,
  actions,
}: {
  apartment: Apartment;
  actions?: ReactNode;
}) {
  const roomCount = apartment.rooms?.length ?? 0;

  return (
    <div className={styles.apartmentProfile}>
      <div className={styles.apartmentProfileInfo}>
        <div className={styles.apartmentHeading}>
          <h2>{apartment.name}</h2>
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(apartment.status)}
            fill="outline"
          >
            {apartmentStatusLabels[apartment.status] ?? apartment.status}
          </Tag>
        </div>
        <p className={styles.apartmentProfileMeta}>
          {apartment.address} · {roomCount} 间房
        </p>
      </div>
      {actions}
    </div>
  );
}
