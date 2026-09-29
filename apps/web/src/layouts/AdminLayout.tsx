import {
  AccountBookOutlined,
  ContactsOutlined,
  DashboardOutlined,
  ExportOutlined,
  FileTextOutlined,
  FundProjectionScreenOutlined,
  HomeOutlined,
  ImportOutlined,
  MenuOutlined,
  MoneyCollectOutlined,
  PayCircleOutlined,
  ProfileOutlined,
  SettingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import {
  App,
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  Layout,
  Modal,
} from 'antd';
import { useState, useMemo, useEffect } from 'react';
import type { MenuProps } from 'antd';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthControllerChangePassword,
  useBillsControllerOverdueSummary,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { useErrorMessage } from '../lib/http';
import {
  TopbarTitleProvider,
  useTopbarTitleValue,
} from '../hooks/useTopbarTitle';
import AdminNav from './AdminNav';
import type { NavGroup } from './AdminNav';

const { Header, Content } = Layout;

/** 面包屑映射（与原型一致） */
const CRUMB_MAP: Record<string, string> = {
  '/': '工作台',
  '/bills': '账单 · 收款',
  '/checkouts': '退房结算',
  '/meter-readings': '抄表',
  '/leases': '租约管理',
  '/apartments': '公寓房间',
  '/master-leases': '拿房合同',
  '/landlords': '房东',
  '/tenants': '租客',
  '/payments': '收支流水',
  '/expenses': '应付 · 付款',
  '/deposits': '押金台账',
  '/investments': '投资测算',
  '/organization': '组织管理',
  '/imports/migration': '数据迁入',
};

/** 所有菜单关联的顶级路由，用于高亮 */
const MENU_KEYS = [
  '/',
  '/bills',
  '/checkouts',
  '/meter-readings',
  '/leases',
  '/apartments',
  '/master-leases',
  '/landlords',
  '/tenants',
  '/payments',
  '/expenses',
  '/deposits',
  '/investments',
  '/organization',
  '/imports/migration',
];

function matchedMenuKey(pathname: string): string {
  const sub = MENU_KEYS.filter((k) => k !== '/').find((k) =>
    pathname.startsWith(k),
  );
  return sub ?? '/';
}

/** 取用户名首字：中文取首字，英文取首字母大写 */
function initial(name: string): string {
  if (!name) return 'U';
  const ch = name.trim().charAt(0);
  return ch.toUpperCase();
}

/** 顶栏页面标题：优先展示页面发布的标题，未发布时回退到分组名（避免跳转瞬间空白） */
function TopbarTitle({ fallback }: { fallback: string }) {
  const title = useTopbarTitleValue();
  return (
    <b
      className="ux-topbar-title"
      title={typeof title === 'string' ? title : undefined}
    >
      {title ?? fallback}
    </b>
  );
}

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [pwdOpen, setPwdOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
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

  // 路由变化后关闭移动端导航抽屉
  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  /** 侧边栏徽标：账单逾期（红）。退房验收在结算事务内闭环，无可办理的独立待办，不设徽标 */
  const overdueQuery = useBillsControllerOverdueSummary({
    query: { refetchInterval: 60_000 },
  });
  const overdueCount = overdueQuery.data?.data?.totalCount ?? 0;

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
            key: '/expenses',
            icon: <WalletOutlined />,
            label: '应付 · 付款',
            path: '/expenses',
          },
          {
            key: '/meter-readings',
            icon: <ThunderboltOutlined />,
            label: '抄表',
            path: '/meter-readings',
          },
          {
            key: '/checkouts',
            icon: <ExportOutlined />,
            label: '退房结算',
            path: '/checkouts',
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
        ],
      },
      {
        title: '资金账务',
        items: [
          {
            key: '/payments',
            icon: <MoneyCollectOutlined />,
            label: '收支流水',
            path: '/payments',
          },
          {
            key: '/deposits',
            icon: <AccountBookOutlined />,
            label: '押金台账',
            path: '/deposits',
          },
          {
            key: '/investments',
            icon: <FundProjectionScreenOutlined />,
            label: '投资测算',
            path: '/investments',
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
        ],
      },
      {
        title: '数据迁移',
        items: [
          {
            key: '/imports/migration',
            icon: <ImportOutlined />,
            label: '数据迁入',
            path: '/imports/migration',
          },
        ],
      },
    ],
    [overdueCount],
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
    <TopbarTitleProvider>
      <Layout
        style={{
          minHeight: '100vh',
          background: 'var(--bg)',
          flexDirection: 'row',
        }}
      >
        {/* 原型样式侧边栏（不使用 AntD Sider/Menu，以 1:1 还原结构/间距/颜色/badge）；移动端隐藏并收进抽屉 */}
        <aside className="ux-sidebar">
          <AdminNav groups={navGroups} activeKey={activeKey} />
        </aside>

        {/* 移动端导航抽屉：顶部汉堡触发，与侧边栏共用 AdminNav */}
        <Drawer
          placement="left"
          open={navOpen}
          onClose={() => setNavOpen(false)}
          width={240}
          closable={false}
          styles={{
            body: {
              padding: 0,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
            },
          }}
        >
          <AdminNav
            groups={navGroups}
            activeKey={activeKey}
            onNavigate={() => setNavOpen(false)}
          />
        </Drawer>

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
                <Button
                  className="ux-mobile-only"
                  type="text"
                  icon={<MenuOutlined />}
                  aria-label="打开导航菜单"
                  onClick={() => setNavOpen(true)}
                  style={{ marginRight: 4, flexShrink: 0 }}
                />
                <TopbarTitle fallback={crumb} />
              </div>
              <div className="tools">
                <Button
                  icon={<ProfileOutlined />}
                  aria-label="新建租约"
                  title="新建租约"
                  onClick={() => void navigate('/leases/new')}
                >
                  <span className="ux-desktop-only">新建租约</span>
                </Button>
                <Button
                  type="primary"
                  icon={<MoneyCollectOutlined />}
                  aria-label="记一笔收款"
                  title="记一笔收款"
                  onClick={() => void navigate('/bills?collect=1')}
                >
                  <span className="ux-desktop-only">记一笔收款</span>
                </Button>
                <Dropdown menu={userMenu} placement="bottomRight">
                  <div className="ux-tb-user">
                    <div className="ux-avatar">
                      {initial(user?.username ?? 'U')}
                    </div>
                    <span className="ux-desktop-only">
                      {user?.username ?? '用户'}
                    </span>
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
    </TopbarTitleProvider>
  );
}
