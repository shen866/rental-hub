import type { Apartment } from '@rental-hub/api-client';
import type { ReactNode } from 'react';
import StatusTag from '../../components/StatusTag';
import { apartmentStatusLabels } from '../../lib/labels';
import styles from './apartment-detail.module.css';

/** 在概览顶部展示地址、房间数、状态和管理操作。 */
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
        <p className={styles.apartmentAddress}>{apartment.address}</p>
        <div className={styles.apartmentProfileMeta}>
          <StatusTag
            status={apartment.status}
            label={apartmentStatusLabels[apartment.status]}
          />
          <span>{roomCount} 间房</span>
        </div>
      </div>
      {actions}
    </div>
  );
}
