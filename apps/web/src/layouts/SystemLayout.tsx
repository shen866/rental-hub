import {
  BankOutlined,
  ControlOutlined,
  DashboardOutlined,
  GiftOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Button, Layout, Menu, Space } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { hasSystemPermission } from '../auth/systemPermissions';
import { ADMIN_MENU_ITEMS } from './adminMenuConfig';

const { Header, Sider, Content } = Layout;

const MENU_ICONS: Record<string, React.ReactNode> = {
  '/admin': <DashboardOutlined />,
  '/admin/organizations': <BankOutlined />,
  '/admin/users': <TeamOutlined />,
  '/admin/preset-roles': <SafetyCertificateOutlined />,
  '/admin/plans': <GiftOutlined />,
  '/admin/configs': <ControlOutlined />,
};

/** 匹配当前路径对应的菜单 key（详情页高亮列表菜单） */
function selectedMenuKey(pathname: string): string {
  const match = ADMIN_MENU_ITEMS.filter((item) => item.key !== '/admin').find(
    (item) => pathname.startsWith(item.key),
  );
  return match?.key ?? '/admin';
}

/** 平台运营后台布局：按系统权限过滤菜单 */
export default function SystemLayout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const menuItems = ADMIN_MENU_ITEMS.filter(
    (item) =>
      !item.permission ||
      hasSystemPermission(user?.systemRole, item.permission),
  ).map((item) => ({
    key: item.key,
    icon: MENU_ICONS[item.key] ?? <SettingOutlined />,
    label: <Link to={item.path}>{item.label}</Link>,
  }));

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        theme="dark"
        width={208}
        style={{
          position: 'sticky',
          top: 0,
          height: '100vh',
        }}
      >
        <div
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              height: 48,
              margin: 12,
              color: '#fff',
              fontSize: 18,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <SettingOutlined style={{ marginRight: 8 }} />
            rental-hub
          </div>
          <div
            className="sider-menu-scroll"
            style={{ flex: 1, overflowY: 'auto' }}
          >
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[selectedMenuKey(location.pathname)]}
              items={menuItems}
            />
          </div>
        </div>
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#fff',
            padding: '0 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <span style={{ fontSize: 16, fontWeight: 600 }}>运营后台</span>
          <Space size="large">
            <Button onClick={() => void navigate('/')}>返回业务后台</Button>
          </Space>
        </Header>
        <Content style={{ padding: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
