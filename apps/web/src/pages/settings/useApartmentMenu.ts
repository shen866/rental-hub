import {
  BillOutline,
  UnorderedListOutline,
  FileOutline,
  TeamOutline,
  SetOutline,
  UploadOutline,
  UserOutline,
  HistogramOutline,
  LocationOutline,
} from 'antd-mobile-icons';
import { dashboardEntry, useOperationGroups } from '../operationGroups';
import { useAuth } from '../../auth/AuthContext';
import { apartmentPath } from '../../lib/businessRoutes';
import useDirectActions from '../dashboard/useDirectActions';
import usePeopleAccess from '../people/usePeopleAccess';
import { hasPermission } from '../../lib/permissions';

/** 工作台只展示有对应摘要的业务入口。 */
export function useApartmentPages() {
  const { user, apartment } = useAuth();

  const base = '/apartments/' + apartment?.apartmentId;
  return [
    {
      title: '房间',
      path: '/apartments',
      icon: UnorderedListOutline,
      visible: hasPermission(user, 'room:view'),
    },
    {
      title: '租约',
      path: '/leases',
      icon: FileOutline,
      visible:
        hasPermission(user, 'lease:view') ||
        hasPermission(user, 'lease:manage'),
    },
    {
      title: '账单',
      path: '/bills',
      icon: BillOutline,
      visible: hasPermission(user, 'bill:view'),
    },
    {
      title: '公寓档案',
      path: base,
      icon: LocationOutline,
      visible: hasPermission(user, 'apartment:view'),
    },
  ].filter((item) => item.visible);
}

/** 两端共用业务分组，窄屏在工作台以外补充快捷办理入口。 */
export default function useApartmentMenu(compact: boolean, pathname: string) {
  const groups = useOperationGroups();
  const direct = useDirectActions();
  const { user, apartment } = useAuth();

  const id = apartment?.apartmentId;
  const base = '/apartments/' + id;
  const can = (...codes: string[]) =>
    codes.some((code) => hasPermission(user, code));
  const {
    title: peopleTitle,
    canViewTenants,
    canViewLandlords,
  } = usePeopleAccess();
  if (!apartment) return [];
  const shortcuts =
    compact && pathname !== apartmentPath('/dashboard', apartment.apartmentId)
      ? direct.filter(
          ({ path }) =>
            pathname !==
            apartmentPath(path.split('?')[0], apartment.apartmentId),
        )
      : [];
  const primary = [
    { ...dashboardEntry, visible: true },
    ...groups.flatMap(({ title, icon, sections }) => {
      const first = sections[0];
      return first
        ? [{ path: first.path, label: title, icon, visible: true }]
        : [];
    }),
  ];
  const menu = [
    { title: '日常经营', items: primary },
    {
      title: '快捷办理',
      items: shortcuts.map((action) => ({ ...action, label: action.title })),
    },
    {
      title: '公寓管理',
      items: [
        {
          path: base,
          label: '公寓档案',
          icon: LocationOutline,
          visible: !!id && can('apartment:view'),
        },
        {
          path: base + '/rooms/batch',
          label: '房间管理',
          icon: UnorderedListOutline,
          visible: !!id && can('room:manage') && can('room:view'),
        },
        {
          path:
            id && can('apartment:view')
              ? base + '?section=contracts'
              : '/master-leases',
          label: '拿房合同',
          icon: FileOutline,
          visible: can('master_lease:view'),
        },
        {
          path: '/people',
          label:
            compact && canViewTenants && canViewLandlords
              ? '租客与房东'
              : (peopleTitle ?? ''),
          icon: UserOutline,
          visible: !!peopleTitle,
        },
        {
          path: '/apartment-operations',
          label: '经营明细',
          icon: HistogramOutline,
          visible: can('ledger:view'),
        },
        {
          path: '/settings/team',
          label: compact ? '成员管理' : '成员与角色',
          icon: TeamOutline,
          visible: apartment.isOwner || can('user:manage'),
        },
        {
          path: '/settings/system',
          label: '公寓配置',
          icon: SetOutline,
          visible: !!apartment?.isOwner || can('settings:manage'),
        },
        {
          path: '/settings/fee-types',
          label: compact ? '附加费类型' : '合同内附加费类型',
          icon: BillOutline,
          visible: can('settings:manage'),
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
  return menu
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.visible),
    }))
    .filter((group) => group.items.length > 0);
}
