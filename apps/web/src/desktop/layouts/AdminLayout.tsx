import { usePermission } from '../auth/AuthContext';
import {
  HomeOutlined,
  MenuOutlined,
  MoneyCollectOutlined,
  ProfileOutlined,
} from '@ant-design/icons';
import { Breadcrumb, Button, Drawer, Grid, Layout, Space } from 'antd';
import { useRef, useState, useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import WorkspaceMenu from './WorkspaceMenu';
import AccountMenu from './AccountMenu';
import { locatePage } from './navigation';

/** 桌面导航、当前位置与全局办理入口。 */
export default function AdminLayout() {
  const has = usePermission();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = locatePage(pathname);
  const wide = Grid.useBreakpoint().lg;
  const [menuOpen, setMenuOpen] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [pathname]);
  const crumbs = [
    ...(current.section ? [{ title: current.section }] : []),
    {
      title: current.detail ? (
        <Link to={current.page.path}>{current.page.label}</Link>
      ) : (
        current.page.label
      ),
    },
    ...(current.detail ? [{ title: current.detail }] : []),
  ];
  return (
    <Layout
      style={{ height: '100vh', overflow: 'hidden', flexDirection: 'row' }}
    >
      {wide ? (
        <aside className="ux-sidebar">
          <div className="ux-brand">
            <HomeOutlined />
            公寓管家
          </div>
          <WorkspaceMenu current={current} />
        </aside>
      ) : (
        <Drawer
          title="公寓管家"
          placement="left"
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          styles={{ body: { padding: 0, background: '#001529' } }}
        >
          <WorkspaceMenu
            current={current}
            onSelect={() => setMenuOpen(false)}
          />
        </Drawer>
      )}
      <div ref={scroll} className="ux-main">
        <header className="ux-topbar">
          <Space>
            {!wide && (
              <Button
                aria-label="打开主导航"
                icon={<MenuOutlined />}
                onClick={() => setMenuOpen(true)}
              />
            )}
            <Breadcrumb items={crumbs} />
          </Space>
          <Space>
            {has('lease:manage') && (
              <Button
                aria-label="新建租约"
                title="新建租约"
                icon={<ProfileOutlined />}
                onClick={() => void navigate('/leases/new')}
              >
                {wide && '新建租约'}
              </Button>
            )}
            {has('payment:collect') && (
              <Button
                aria-label="记一笔收款"
                title="记一笔收款"
                type="primary"
                icon={<MoneyCollectOutlined />}
                onClick={() => void navigate('/bills?collect=1')}
              >
                {wide && '记一笔收款'}
              </Button>
            )}
            <AccountMenu />
          </Space>
        </header>
        <main className="ux-content">
          <Outlet />
        </main>
      </div>
    </Layout>
  );
}
