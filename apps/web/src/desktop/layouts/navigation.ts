import {
  HomeOutlined,
  ApartmentOutlined,
  ToolOutlined,
  AccountBookOutlined,
  SettingOutlined,
} from '@ant-design/icons';

export interface NavigationPage {
  path: string;
  label: string;
  detail?: string;
}

interface NavigationSection {
  icon: typeof HomeOutlined;
  label: string;
  pages: NavigationPage[];
}

export const dashboard = { path: '/', label: '工作台' };

export const sections: NavigationSection[] = [
  {
    label: '房源与拿房',
    icon: HomeOutlined,
    pages: [
      { path: '/apartments', label: '公寓房间', detail: '公寓详情' },
      { path: '/landlords', label: '房东' },
      { path: '/master-leases', label: '拿房合同', detail: '合同详情' },
      { path: '/investments', label: '投资测算' },
    ],
  },
  {
    label: '租赁办理',
    icon: ApartmentOutlined,
    pages: [
      { path: '/bookings', label: '预订记录' },
      { path: '/tenants', label: '租客' },
      { path: '/leases', label: '租约管理', detail: '租约详情' },
      { path: '/checkouts', label: '退房结算', detail: '结算详情' },
    ],
  },
  {
    label: '日常运营',
    icon: ToolOutlined,
    pages: [
      { path: '/meter-readings', label: '抄表' },
      { path: '/work-orders', label: '工单' },
    ],
  },
  {
    label: '财务管理',
    icon: AccountBookOutlined,
    pages: [
      { path: '/bills', label: '账单收款', detail: '账单详情' },
      { path: '/expenses', label: '应付付款' },
      { path: '/payments', label: '收支流水' },
      { path: '/deposits', label: '押金台账' },
    ],
  },
  {
    label: '系统管理',
    icon: SettingOutlined,
    pages: [
      { path: '/organization', label: '团队与业务设置' },
      { path: '/imports/migration', label: '数据迁入', detail: '批次确认' },
    ],
  },
];

/** 列表和下属办理页共享菜单项，面包屑区分详情与新建。 */
export function locatePage(pathname: string): {
  section?: string;
  page: NavigationPage;
  detail?: string;
} {
  const path = pathname.replace(/\/+$/, '') || '/';
  for (const section of sections) {
    const page = section.pages.find(
      (p) => path === p.path || path.startsWith(p.path + '/'),
    );
    if (page) {
      const detail =
        path === '/leases/new'
          ? '新建租约'
          : path !== page.path
            ? page.detail
            : undefined;
      return { section: section.label, page, detail };
    }
  }
  return { section: undefined, page: dashboard, detail: undefined };
}
