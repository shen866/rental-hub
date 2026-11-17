import entityCardStyles from './EntityCard.module.css';
import {
  AppstoreOutline,
  BillOutline,
  CalendarOutline,
  ContentOutline,
  EnvironmentOutline,
  FileOutline,
  KeyOutline,
  SetOutline,
  StarOutline,
} from 'antd-mobile-icons';

const entityIcons = {
  apartment: EnvironmentOutline,
  bill: BillOutline,
  booking: CalendarOutline,
  lease: FileOutline,
  masterLease: ContentOutline,
  record: FileOutline,
  room: KeyOutline,
  workOrderRepair: SetOutline,
  workOrderCleaning: StarOutline,
  workOrderRenovation: AppstoreOutline,
};

export type EntityCardType = keyof typeof entityIcons;

export default function EntityCardIcon({ type }: { type: EntityCardType }) {
  const Icon = entityIcons[type];
  return (
    <Icon className={entityCardStyles.entityCardIcon} aria-hidden="true" />
  );
}
