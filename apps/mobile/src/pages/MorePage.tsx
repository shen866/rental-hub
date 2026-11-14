import { Card } from 'antd-mobile';
import { TeamOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const sections = [
  {
    title: '业务档案',
    items: [
      {
        title: '租客档案',
        description: '查看租客和在租信息',
        path: '/tenants',
        permissions: ['lease:view', 'lease:manage'],
        icon: <TeamOutline />,
      },
      {
        title: '房东档案',
        description: '维护房东资料与收款账户',
        path: '/landlords',
        permissions: ['landlord:view', 'landlord:manage'],
        icon: <TeamOutline />,
      },
    ],
  },
  {
    title: '经营分析',
    items: [
      {
        title: '投资测算',
        description: '比较项目收益方案',
        path: '/investments',
        permissions: ['investment:view', 'investment:manage'],
        icon: <UnorderedListOutline />,
      },
    ],
  },
  {
    title: '数据管理',
    items: [
      {
        title: '数据迁入',
        description: '导入并核对历史台账',
        path: '/imports/migration',
        permissions: ['import:manage'],
        icon: <UnorderedListOutline />,
      },
    ],
  },
];

/** Keeps infrequent directories and administration tools out of daily task flows. */
export default function MorePage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  return (
    <div className="page more-page">
      <header className="more-intro">
        <span className="dashboard-eyebrow">低频业务与档案</span>
        <h2>更多管理工具</h2>
        <p>日常任务、房源、租务和账务已在底部导航。</p>
      </header>
      {sections.map((section) => {
        const items = section.items.filter((item) =>
          item.permissions.some((permission) =>
            hasPermission(user, permission),
          ),
        );
        if (!items.length) return null;
        return (
          <section className="more-section" key={section.title}>
            <h3>{section.title}</h3>
            <Card className="more-card">
              {items.map((item) => (
                <button
                  className="more-entry"
                  key={item.path}
                  onClick={() => void navigate(item.path)}
                >
                  <span className="more-entry-icon">{item.icon}</span>
                  <span className="more-entry-copy">
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                  </span>
                  <span className="more-entry-arrow" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
            </Card>
          </section>
        );
      })}
    </div>
  );
}
