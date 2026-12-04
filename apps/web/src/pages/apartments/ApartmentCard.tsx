import type { Apartment, MasterLease } from '@rental-hub/api-client';
import { Tag } from 'antd-mobile';
import { LocationOutline, RightOutline } from 'antd-mobile-icons';
import { mobileStatusColor } from '../../lib/status-color';
import { apartmentStatusLabels } from '../../lib/labels';
import ActionCard from '../../components/ActionCard';
import ApartmentContractSummary from './ApartmentContractSummary';
import ApartmentRoomSummary from './ApartmentRoomSummary';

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
    <ActionCard
      aria-label={`公寓 ${apartment.name} 的操作`}
      onView={onClick}
      className="[--adm-card-padding-inline:0px] [--adm-card-body-padding-block:0px] relative overflow-hidden
        card-frame border border-solid border-line rounded-ui-card
        shadow-ui-card"
    >
      <div className="py-3 px-4 [@media(max-width:380px)]:px-4">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <span className="grid flex-none w-8 h-8 place-items-center rounded-[11px] [background:var(--adm-color-wathet)] text-primary text-[19px]">
              <LocationOutline />
            </span>
            <div className="min-w-0 [&_p]:mt-1 [&_p]:text-muted [&_p]:text-ui-meta [&_p]:leading-ui-body">
              <h3>{apartment.name}</h3>
              <p>{apartment.address}</p>
            </div>
          </div>
          <div className="flex flex-none items-center gap-1">
            <div className="flex flex-col items-end gap-1 whitespace-nowrap">
              <Tag
                className="status-tag"
                color={mobileStatusColor(apartment.status)}
                fill="outline"
              >
                {apartmentStatusLabels[apartment.status] ?? apartment.status}
              </Tag>
              {apartment.isRenovating && (
                <Tag
                  className="status-tag"
                  color="var(--status-warning)"
                  fill="outline"
                >
                  工单占用
                </Tag>
              )}
            </div>
            <RightOutline className="[color:var(--adm-color-weak)] text-[15px]" />
          </div>
        </header>
        <ApartmentRoomSummary apartment={apartment} />
      </div>
      <ApartmentContractSummary masterLease={masterLease} />
    </ActionCard>
  );
}
