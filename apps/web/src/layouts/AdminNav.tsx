import { PayCircleOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** 侧边栏菜单项（原型：深色 #0f172a · 分组 · 选中色 primary · badge） */
export interface NavItem {
  key: string;
  icon: ReactNode;
  label: string;
  path: string;
  badge?: number;
  badgeTone?: 'danger' | 'warn';
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

interface AdminNavProps {
  groups: NavGroup[];
  activeKey: string;
  /** 移动端点击菜单后关闭抽屉 */
  onNavigate?: () => void;
}

/**
 * 导航内容：品牌区 + 分组菜单。
 * 桌面端渲染在固定侧边栏内，移动端渲染在顶部汉堡触发的抽屉内，两侧共用同一份结构。
 */
export default function AdminNav({
  groups,
  activeKey,
  onNavigate,
}: AdminNavProps) {
  return (
    <div className="ux-nav-shell">
      <div className="ux-brand">
        <div className="logo">
          <PayCircleOutlined />
        </div>
        <span>公寓管家</span>
      </div>
      <nav className="ux-nav">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="ux-nav-group">{g.title}</div>
            {g.items.map((it) => {
              const active = it.key === activeKey;
              return (
                <Link
                  key={it.key}
                  to={it.path}
                  className={`ux-nav-item${active ? ' active' : ''}`}
                  onClick={onNavigate}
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
    </div>
  );
}
