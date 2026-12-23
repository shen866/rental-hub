import {
  AppOutline,
  BillOutline,
  CalendarOutline,
  FileOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const definitions = [
  {
    title: '账单',
    icon: BillOutline,
    sections: [
      { path: '/bills', label: '应收账单', permissions: ['bill:view'] },
      { path: '/expenses', label: '应付支出', permissions: ['expense:view'] },
      {
        path: '/payments',
        label: '收支流水',
        permissions: ['bill:view', 'expense:view'],
      },
      {
        path: '/deposits',
        label: '押金台账',
        permissions: ['deposit:view', 'master_lease:view'],
      },
    ],
  },
  {
    title: '招租',
    icon: CalendarOutline,
    sections: [
      {
        path: '/bookings',
        label: '预订',
        permissions: ['lease:view', 'lease:manage'],
      },
    ],
  },
  {
    title: '房源',
    icon: UnorderedListOutline,
    sections: [
      { path: '/apartments', label: '房间', permissions: ['room:view'] },
      {
        path: '/meter-readings',
        label: '水电抄表',
        permissions: ['bill:view'],
      },
      { path: '/work-orders', label: '工单', permissions: ['work_order:view'] },
    ],
  },
  {
    title: '租约',
    icon: FileOutline,
    sections: [
      {
        path: '/leases',
        label: '租约列表',
        permissions: ['lease:view', 'lease:manage'],
      },
      {
        path: '/checkouts',
        label: '退房结算',
        permissions: ['lease:view', 'master_lease:view'],
      },
    ],
  },
] as const;

type OperationGroup = (typeof definitions)[number];
export type OperationPath = OperationGroup['sections'][number]['path'];
export const operationGroups: readonly {
  title: string;
  icon: OperationGroup['icon'];
  sections: readonly {
    path: OperationPath;
    label: string;
    permissions: readonly string[];
  }[];
}[] = definitions;

export type OperationProps = {
  layout: { title: string; sections?: ReactNode };
  params: URLSearchParams;
};

/** 各组从当前岗位可查看的第一项进入，直达地址仍由对应页面检查权限。 */
export function useOperationGroups() {
  const { user } = useAuth();
  return operationGroups.map((group) => ({
    ...group,
    sections: group.sections.filter((section) =>
      section.permissions.some((code) => hasPermission(user, code)),
    ),
  }));
}

export const dashboardEntry = {
  path: '/dashboard',
  label: '工作台',
  icon: AppOutline,
};
