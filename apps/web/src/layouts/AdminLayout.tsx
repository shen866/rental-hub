import {
  AccountBookOutlined,
  ApartmentOutlined,
  ContactsOutlined,
  DashboardOutlined,
  ExportOutlined,
  FileTextOutlined,
  HomeOutlined,
  ImportOutlined,
  MoneyCollectOutlined,
  PayCircleOutlined,
  ProfileOutlined,
  SettingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  TransactionOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { App, Button, Dropdown, Form, Input, Layout, Modal } from 'antd';
import type { ReactNode } from 'react';
import { useState, useMemo, useEffect } from 'react';
import type { MenuProps } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthControllerChangePassword,
  useBillsControllerOverdueSummary,
  useCheckoutsControllerList,
  useImportsControllerHandovers,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { SearchInput } from '../components';
import { handoverMissingItems } from '../lib/handover';
import { useErrorMessage } from '../lib/http';

const { Header, Content } = Layout;

/** 面包屑映射（与原型一致） */
const CRUMB_MAP: Record<string, string> = {
  '/': '工作台',
  '/bills': '账单 · 收款',
  '/checkouts': '退房结算',
  '/meter-readings': '分表抄表',
  '/master-meter-readings': '总表抄表',
  '/leases': '租约管理',
  '/apartments': '公寓房间',
  '/master-leases': '拿房合同',
  '/landlords': '房东',
  '/tenants': '租客',
  '/payments': '收款记录',
  '/expenses': '应付 · 付款',
  '/disbursements': '付款记录',
  '/deposits': '押金台账',
  '/organization': '组织管理',
  '/imports/history': '历史数据导入',
  '/imports/handover': '接管检查',
};

/** 所有菜单关联的顶级路由，用于高亮 */
const MENU_KEYS = [
  '/',
  '/bills',
  '/checkouts',
  '/meter-readings',
  '/master-meter-readings',
  '/leases',
  '/apartments',
  '/master-leases',
  '/landlords',
  '/tenants',
  '/payments',
  '/expenses',
  '/disbursements',
  '/deposits',
  '/organization',
  '/imports/history',
  '/imports/handover',
];

function matchedMenuKey(pathname: string): string {
  const sub = MENU_KEYS.filter((k) => k !== '/').find((k) =>
    pathname.startsWith(k),
  );
  return sub ?? '/';
}

/** 全局搜索：按原型跳转账单页 */
function GlobalSearch() {
  const navigate = useNavigate();
  return (
    <SearchInput
      width={220}
      placeholder="请输入房间号、租客或房东"
      onSearch={(kw) => void navigate(`/bills?q=${encodeURIComponent(kw)}`)}
    />
  );
}

/** 侧边栏菜单项（原型：深色 #0f172a · 分组 · 选中色 primary · badge） */
interface NavItem {
  key: string;
  icon: ReactNode;
  label: string;
  path: string;
  badge?: number;
  badgeTone?: 'danger' | 'warn';
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

/** 取用户名首字：中文取首字，英文取首字母大写 */
function initial(name: string): string {
  if (!name) return 'U';
  const ch = name.trim().charAt(0);
  return ch.toUpperCase();
}

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdForm] = Form.useForm<{
    oldPassword: string;
    newPassword: string;
  }>();

  const changePassword = useAuthControllerChangePassword({
    mutation: {
      onSuccess: () => {
        message.success('密码已修改，请重新登录');
        setPwdOpen(false);
        signOut();
        void navigate('/login');
      },
      onError: showError,
    },
  });

  // 管理后台为独立滚动容器，避免 body 滚动导致顶栏/侧边栏错位
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  /** 侧边栏徽标：账单逾期（红）/ 退房待验收（琥珀）/ 接管待办理（琥珀） */
  const overdueQuery = useBillsControllerOverdueSummary({
    query: { refetchInterval: 60_000 },
  });
  const pendingCheckoutQuery = useCheckoutsControllerList(
    { status: 'PENDING' },
    { query: { refetchInterval: 60_000 } },
  );
  const handoverQuery = useImportsControllerHandovers({
    query: { refetchInterval: 60_000 },
  });
  const overdueCount = overdueQuery.data?.data?.totalCount ?? 0;
  const pendingCheckoutCount =
    (pendingCheckoutQuery.data?.data?.total ?? 0) || 0;
  const handoverPendingCount = (handoverQuery.data?.data ?? []).filter(
    (item) =>
      item.lease.importHandover &&
      handoverMissingItems(item.lease.importHandover, item.unverifiedBillCount)
        .length > 0,
  ).length;

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        title: '工作台',
        items: [
          {
            key: '/',
            icon: <DashboardOutlined />,
            label: '工作台',
            path: '/',
          },
        ],
      },
      {
        title: '日常收租',
        items: [
          {
            key: '/bills',
            icon: <PayCircleOutlined />,
            label: '账单 · 收款',
            path: '/bills',
            badge: overdueCount || undefined,
            badgeTone: 'danger',
          },
          {
            key: '/meter-readings',
            icon: <ApartmentOutlined />,
            label: '分表抄表',
            path: '/meter-readings',
          },
          {
            key: '/master-meter-readings',
            icon: <ThunderboltOutlined />,
            label: '总表抄表',
            path: '/master-meter-readings',
          },
        ],
      },
      {
        title: '租务管理',
        items: [
          {
            key: '/leases',
            icon: <ProfileOutlined />,
            label: '租约管理',
            path: '/leases',
          },
          {
            key: '/apartments',
            icon: <HomeOutlined />,
            label: '公寓房间',
            path: '/apartments',
          },
          {
            key: '/master-leases',
            icon: <FileTextOutlined />,
            label: '拿房合同',
            path: '/master-leases',
          },
          {
            key: '/landlords',
            icon: <ContactsOutlined />,
            label: '房东',
            path: '/landlords',
          },
          {
            key: '/tenants',
            icon: <TeamOutlined />,
            label: '租客',
            path: '/tenants',
          },
          {
            key: '/checkouts',
            icon: <ExportOutlined />,
            label: '退房结算',
            path: '/checkouts',
            badge: pendingCheckoutCount || undefined,
            badgeTone: 'warn',
          },
        ],
      },
      {
        title: '资金账务',
        items: [
          {
            key: '/payments',
            icon: <MoneyCollectOutlined />,
            label: '收款记录',
            path: '/payments',
          },
          {
            key: '/expenses',
            icon: <WalletOutlined />,
            label: '应付 · 付款',
            path: '/expenses',
          },
          {
            key: '/disbursements',
            icon: <TransactionOutlined />,
            label: '付款记录',
            path: '/disbursements',
          },
          {
            key: '/deposits',
            icon: <AccountBookOutlined />,
            label: '押金台账',
            path: '/deposits',
          },
        ],
      },
      {
        title: '系统',
        items: [
          {
            key: '/organization',
            icon: <SettingOutlined />,
            label: '组织管理',
            path: '/organization',
          },
          {
            key: '/imports/history',
            icon: <ImportOutlined />,
            label: '历史数据导入',
            path: '/imports/history',
          },
          {
            key: '/imports/handover',
            icon: <FileTextOutlined />,
            label: '接管检查',
            path: '/imports/handover',
            badge: handoverPendingCount || undefined,
            badgeTone: 'warn',
          },
        ],
      },
    ],
    [overdueCount, pendingCheckoutCount, handoverPendingCount],
  );

  const activeKey = matchedMenuKey(location.pathname);
  const crumb = CRUMB_MAP[activeKey] ?? '工作台';

  /** 用户下拉菜单 */
  const userMenu: MenuProps = {
    items: [
      { key: 'password', label: '修改密码' },
      { key: 'logout', label: '退出登录', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'password') {
        setPwdOpen(true);
      } else if (key === 'logout') {
        signOut();
        void navigate('/login');
      }
    },
  };

  return (
    <Layout
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        flexDirection: 'row',
      }}
    >
      {/* 原型样式侧边栏（不使用 AntD Sider/Menu，以 1:1 还原结构/间距/颜色/badge） */}
      <aside className="ux-sidebar">
        <div className="ux-brand">
          <div className="logo">
            <PayCircleOutlined />
          </div>
          <span>公寓管家</span>
        </div>
        <nav className="ux-nav">
          {navGroups.map((g) => (
            <div key={g.title}>
              <div className="ux-nav-group">{g.title}</div>
              {g.items.map((it) => {
                const active = it.key === activeKey;
                return (
                  <Link
                    key={it.key}
                    to={it.path}
                    className={`ux-nav-item${active ? ' active' : ''}`}
                  >
                    <span className="ic">{it.icon}</span>
                    <span>{it.label}</span>
                    {it.badge ? (
                      <span
                        className={`badge${it.badgeTone === 'warn' ? ' amber' : ''}`}
                      >
                        {it.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* 主区域 */}
      <div className="ux-main">
        <Header
          style={{
            height: 0,
            lineHeight: 'normal',
            padding: 0,
            border: 'none',
            background: 'transparent',
          }}
        >
          <div className="ux-topbar">
            <div className="crumbs">
              <b>{crumb}</b>
            </div>
            <div className="tools">
              <GlobalSearch />
              <Button
                icon={<ProfileOutlined />}
                onClick={() => void navigate('/leases?new=1')}
              >
                新建租约
              </Button>
              <Button
                type="primary"
                icon={<MoneyCollectOutlined />}
                onClick={() => void navigate('/bills?collect=1')}
              >
                记一笔收款
              </Button>
              <Dropdown menu={userMenu} placement="bottomRight">
                <div className="ux-tb-user">
                  <div className="ux-avatar">
                    {initial(user?.username ?? 'U')}
                  </div>
                  <span>{user?.username ?? '用户'}</span>
                </div>
              </Dropdown>
            </div>
          </div>
        </Header>

        <Content style={{ padding: 0, background: 'transparent' }}>
          <div className="ux-content">
            <Outlet />
          </div>
        </Content>
      </div>

      <Modal
        title="修改密码"
        open={pwdOpen}
        onCancel={() => setPwdOpen(false)}
        onOk={() => pwdForm.submit()}
        confirmLoading={changePassword.isPending}
        destroyOnHidden
      >
        <Form
          form={pwdForm}
          layout="vertical"
          preserve={false}
          onFinish={(values) => changePassword.mutate({ data: values })}
        >
          <Form.Item
            name="oldPassword"
            label="原密码"
            rules={[{ required: true, message: '请输入原密码' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: '请输入新密码' },
              { min: 6, message: '至少 6 位' },
            ]}
          >
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>
    </Layout>
  );
}
