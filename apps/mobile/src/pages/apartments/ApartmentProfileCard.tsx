import type { Apartment } from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { apartmentStatusLabels } from '../../lib/labels';
import ApartmentActions from './ApartmentActions';
import MasterLeaseSummary from './MasterLeaseSummary';
import apartmentStyles from './apartment-detail.module.css';

/** 在同一张卡片中直接展示公寓基本资料和拿房合同。 */
export default function ApartmentProfileCard({
  apartment,
  canManage,
  onEdit,
  onDelete,
  deleting,
}: {
  apartment: Apartment;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  return (
    <Section
      title={
        <span className={apartmentStyles.apartmentTitleWithStatus}>
          <span>公寓资料</span>
          <StatusTag
            status={apartment.status}
            label={apartmentStatusLabels[apartment.status]}
          />
        </span>
      }
      extra={
        canManage && (
          <ApartmentActions
            onEdit={onEdit}
            onDelete={onDelete}
            deleting={deleting}
          />
        )
      }
    >
      <DescriptionList
        items={[
          { label: '公寓名称', value: apartment.name },
          { label: '地址', value: apartment.address },
          { label: '房间数量', value: `${apartment.rooms?.length ?? 0} 间` },
        ]}
      />
      <MasterLeaseSummary apartmentId={apartment.id} />
    </Section>
  );
}
