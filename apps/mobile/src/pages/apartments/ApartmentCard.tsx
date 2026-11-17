import type { Apartment, MasterLease } from '@rental-hub/api-client';
import { Card, Tag } from 'antd-mobile';
import { LocationOutline, RightOutline } from 'antd-mobile-icons';
import StatusTag from '../../components/StatusTag';
import { apartmentStatusLabels } from '../../lib/labels';
import ApartmentContractSummary from './ApartmentContractSummary';
import ApartmentRoomSummary from './ApartmentRoomSummary';
import styles from './apartment-card.module.css';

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
      <Card className={styles.apartmentCard} bodyClassName={styles.cardBody}>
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
                <StatusTag
                  status={apartment.status}
                  label={apartmentStatusLabels[apartment.status]}
                />
                {apartment.isRenovating && (
                  <Tag color="warning" fill="outline">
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
