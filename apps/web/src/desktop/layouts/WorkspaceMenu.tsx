import { usePermission } from '../auth/AuthContext';
import { DashboardOutlined } from '@ant-design/icons';
import { Badge, Menu, Space } from 'antd';
import { Link } from 'react-router-dom';
import { useBillsControllerOverdueSummary } from '@rental-hub/api-client';
import {
  sections,
  dashboard,
  type locatePage,
  type NavigationPage,
} from './navigation';

const OVERDUE_REFRESH_MS = 60_000;

/** 按业务分组展示入口，并在收款入口提示逾期笔数。 */
export default function WorkspaceMenu({
  current,
  onSelect,
}: {
  current: ReturnType<typeof locatePage>;
  onSelect?: () => void;
}) {
  const has = usePermission();
  const overdue = useBillsControllerOverdueSummary({
    query: { enabled: has('bill:view'), refetchInterval: OVERDUE_REFRESH_MS },
  });
  const pageItem = (page: NavigationPage) => ({
    key: page.path,
    label: (
      <Link to={page.path} onClick={onSelect}>
        <Space>
          {page.label}
          {page.path === '/bills' && (
            <Badge count={overdue.data?.data?.totalCount} />
          )}
        </Space>
      </Link>
    ),
  });
  return (
    <nav aria-label="主导航">
      <Menu
        theme="dark"
        mode="inline"
        key={current.section ?? '/'}
        selectedKeys={[current.page.path]}
        defaultOpenKeys={current.section ? [current.section] : []}
        items={[
          { ...pageItem(dashboard), icon: <DashboardOutlined /> },
          ...sections
            .map((section) => ({
              ...section,
              pages: section.pages.filter(
                (page) => !page.permissions || page.permissions.some(has),
              ),
            }))
            .filter((section) => section.pages.length)
            .map((section) => {
              const Icon = section.icon;
              return {
                key: section.label,
                label: section.label,
                icon: <Icon />,
                children: section.pages.map(pageItem),
              };
            }),
        ]}
      />
    </nav>
  );
}
