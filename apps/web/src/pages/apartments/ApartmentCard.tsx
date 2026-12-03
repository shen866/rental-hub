import type { Apartment, MasterLease } from '@rental-hub/api-client';
import { Card, Tag } from 'antd-mobile';
import { LocationOutline, RightOutline } from 'antd-mobile-icons';
import { mobileStatusColor } from '../../lib/status-color';
import { apartmentStatusLabels } from '../../lib/labels';
import ApartmentContractSummary from './ApartmentContractSummary';
import ApartmentRoomSummary from './ApartmentRoomSummary';
import statusStyles from '../../styles/status-tag.module.css';
import styles from './ApartmentCard.module.css';

/** 公寓专属卡片：身份区、经营主指标和底部合同信息带。 */
export default function ApartmentCard({
  apartment,
  masterLease,
  onClick,
}: {
  apartment: Apartment;
  masterLease?: MasterLease | null;
  onClick: () => void;
}) {
  return (
    <div
      className={styles.cardLink}
      role="link"
      tabIndex={0}
      aria-label={`查看公寓 ${apartment.name}`}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <Card className={styles.apartmentCard}>
        <div className={styles.cardMain}>
          <header className={styles.cardHeader}>
            <div className={styles.apartmentIdentity}>
              <span className={styles.apartmentMark}>
                <LocationOutline />
              </span>
              <div className={styles.apartmentHeading}>
                <h3>{apartment.name}</h3>
                <p>{apartment.address}</p>
              </div>
            </div>
            <div className={styles.headerSide}>
              <div className={styles.cardStatus}>
                <Tag
                  className={statusStyles.statusTag}
                  color={mobileStatusColor(apartment.status)}
                  fill="outline"
                >
                  {apartmentStatusLabels[apartment.status] ?? apartment.status}
                </Tag>
                {apartment.isRenovating && (
                  <Tag
                    className={statusStyles.statusTag}
                    color="var(--status-warning)"
                    fill="outline"
                  >
                    工单占用
                  </Tag>
                )}
              </div>
              <RightOutline className={styles.navigationIcon} />
            </div>
          </header>
          <ApartmentRoomSummary apartment={apartment} />
        </div>
        <ApartmentContractSummary masterLease={masterLease} />
      </Card>
    </div>
  );
}
