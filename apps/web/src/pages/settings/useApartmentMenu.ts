import {
  BillOutline,
  PayCircleOutline,
  FileOutline,
  TeamOutline,
  SetOutline,
  UploadOutline,
  UserOutline,
  CalendarOutline,
  HistogramOutline,
  KeyOutline,
  LocationOutline,
} from 'antd-mobile-icons';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

/** 经营事项、核账和公寓管理分别按当前成员权限展示，零待办时仍能找到历史记录。 */
export default function useApartmentMenu() {
  const { user, apartment } = useAuth();

  if (!apartment) return [];
  const can = (...codes: string[]) =>
    codes.some((code) => hasPermission(user, code));
  const groups = [
    {
      title: '日常经营',
      items: [
        {
          path: '/bookings',
          label: '预订',
          icon: CalendarOutline,
          visible: can('lease:view', 'lease:manage'),
        },
        {
          path: '/checkouts',
          label: '退房结算',
          icon: KeyOutline,
          visible: can('lease:view', 'master_lease:view'),
        },
        {
          path: '/meter-readings',
          label: '水电抄表',
          icon: HistogramOutline,
          visible: can('bill:view'),
        },
        {
          path: '/work-orders',
          label: '工单',
          icon: SetOutline,
          visible: can('work_order:view'),
        },
      ],
    },
    {
      title: '财务与对账',
      items: [
        {
          path: '/apartment-operations',
          label: '经营明细',
          icon: HistogramOutline,
          visible: can('ledger:view'),
        },
        {
          path: '/payments',
          label: '收支流水',
          icon: PayCircleOutline,
          visible: can('bill:view', 'expense:view'),
        },
        {
          path: '/expenses',
          label: '支出记录',
          icon: FileOutline,
          visible: can('expense:view'),
        },
        {
          path: '/deposits',
          label: '押金台账',
          icon: BillOutline,
          visible: can('deposit:view', 'master_lease:view'),
        },
      ],
    },
    {
      title: '公寓管理',
      items: [
        {
          path: '/apartments/' + apartment.apartmentId,
          label: '公寓档案与拿房合同',
          icon: LocationOutline,
          visible: can('apartment:view'),
        },
        {
          path: '/settings/team',
          label: '成员与角色',
          icon: TeamOutline,
          visible: apartment.isOwner || can('user:manage'),
        },
        {
          path: '/settings/system',
          label: '经营设置',
          icon: SetOutline,
          visible: apartment.isOwner || can('settings:manage'),
        },
        {
          path: '/settings/fee-types',
          label: '合同内附加费类型',
          icon: BillOutline,
          visible: can('settings:manage'),
        },
        {
          path: '/people',
          label: '租客与房东档案',
          icon: UserOutline,
          visible: can('data:purge'),
        },
        {
          path: '/imports/migration',
          label: '数据迁移',
          icon: UploadOutline,
          visible: can('import:manage', 'data:export'),
        },
      ],
    },
  ];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.visible),
    }))
    .filter((group) => group.items.length > 0);
}
