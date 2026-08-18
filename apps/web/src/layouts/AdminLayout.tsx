import {
  AccountBookOutlined,
  ApartmentOutlined,
  ContactsOutlined,
  DashboardOutlined,
  FileTextOutlined,
  HomeOutlined,
  MoneyCollectOutlined,
  PayCircleOutlined,
  ProfileOutlined,
  ReadOutlined,
  SettingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  TransactionOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  App,
  Avatar,
  Button,
  Dropdown,
  Form,
  Input,
  Layout,
  Menu,
  Modal,
  Select,
  Space,
} from 'antd';
import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthControllerChangePassword,
  useOrganizationsControllerListMyOrganizations,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { isSystemUser } from '../auth/systemPermissions';
import { useErrorMessage } from '../lib/http';

const { Header, Sider, Content } = Layout;

const MENU_ITEMS = [
  { key: '/', icon: <DashboardOutlined />, label: <Link to="/">工作台</Link> },
  {
    type: 'group' as const,
    key: 'group-property',
    label: '房源与契约',
    children: [
      {
        key: '/apartments',
        icon: <HomeOutlined />,
        label: <Link to="/apartments">公寓房间</Link>,
      },
      {
        key: '/master-leases',
        icon: <FileTextOutlined />,
        label: <Link to="/master-leases">拿房合同</Link>,
      },
      {
        key: '/leases',
        icon: <ProfileOutlined />,
        label: <Link to="/leases">租约</Link>,
      },
      {
        key: '/landlords',
        icon: <ContactsOutlined />,
        label: <Link to="/landlords">房东</Link>,
      },
      {
        key: '/tenants',
        icon: <TeamOutlined />,
        label: <Link to="/tenants">租客</Link>,
      },
    ],
  },
  {
    type: 'group' as const,
    key: 'group-finance',
    label: '资金账务',
    children: [
      {
        key: '/bills',
        icon: <ReadOutlined />,
        label: <Link to="/bills">账单</Link>,
      },
      {
        key: '/payments',
        icon: <MoneyCollectOutlined />,
        label: <Link to="/payments">收款记录</Link>,
      },
      {
        key: '/expenses',
        icon: <WalletOutlined />,
        label: <Link to="/expenses">应付</Link>,
      },
      {
        key: '/disbursements',
        icon: <TransactionOutlined />,
        label: <Link to="/disbursements">付款记录</Link>,
      },
      {
        key: '/deposits',
        icon: <AccountBookOutlined />,
        label: <Link to="/deposits">押金台账</Link>,
      },
    ],
  },
  {
    type: 'group' as const,
    key: 'group-meter',
    label: '水电抄表',
    children: [
      {
        key: '/meter-readings',
        icon: <ApartmentOutlined />,
        label: <Link to="/meter-readings">分表抄表</Link>,
      },
      {
        key: '/master-meter-readings',
        icon: <ThunderboltOutlined />,
        label: <Link to="/master-meter-readings">总表抄表</Link>,
      },
    ],
  },
  { type: 'divider' as const },
  {
    key: '/organization',
    icon: <SettingOutlined />,
    label: <Link to="/organization">组织管理</Link>,
  },
];

/** 所有可跳转的菜单 key（含分组内的子项） */
const MENU_KEYS = MENU_ITEMS.flatMap((item) =>
  'children' in item && item.children
    ? item.children.map((child) => child.key)
    : 'key' in item && item.key
      ? [item.key]
      : [],
);

/** 匹配当前路径对应的菜单 key（前缀匹配，详情页高亮列表菜单） */
function selectedMenuKey(pathname: string): string {
  const match = MENU_KEYS.filter((key) => key !== '/').find((key) =>
    pathname.startsWith(key),
  );
  return match ?? '/';
}

interface OrgMemberEntry {
  organization?: { id: string; name: string };
}

export default function AdminLayout() {
  const { user, org, selectOrg, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdForm] = Form.useForm<{
    oldPassword: string;
    newPassword: string;
  }>();

  const { data: orgsResp } = useOrganizationsControllerListMyOrganizations();
  const orgOptions = ((orgsResp?.data ?? []) as OrgMemberEntry[])
    .map((entry) => entry.organization)
    .filter((o): o is { id: string; name: string } => Boolean(o))
    .map((o) => ({ label: o.name, value: o.id }));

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
            <PayCircleOutlined style={{ marginRight: 8 }} />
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
              items={MENU_ITEMS}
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
            justifyContent: 'flex-end',
            alignItems: 'center',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Space size="large">
            {isSystemUser(user?.systemRole) && (
              <Button onClick={() => void navigate('/admin')}>运营后台</Button>
            )}
            <Select
              style={{ minWidth: 200 }}
              placeholder="选择组织"
              value={org?.id}
              options={orgOptions}
              onChange={(id) => {
                const target = orgOptions.find((o) => o.value === id);
                if (target) {
                  selectOrg({ id: target.value, name: target.label });
                  void queryClient.invalidateQueries();
                }
              }}
            />
            <Dropdown
              menu={{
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
              }}
            >
              <Space style={{ cursor: 'pointer' }}>
                <Avatar size="small" icon={<UserOutlined />} />
                {user?.username ?? '用户'}
              </Space>
            </Dropdown>
          </Space>
        </Header>
        <Content style={{ padding: 24 }}>
          <Outlet />
        </Content>
      </Layout>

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
