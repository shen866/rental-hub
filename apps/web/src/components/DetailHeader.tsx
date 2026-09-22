import type { ReactNode } from 'react';
import { Button, Tooltip } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { usePageHeadSticky } from '../hooks/useStickyScroll';
import { useTopbarTitle } from '../hooks/useTopbarTitle';

interface DetailHeaderProps {
  /** 首字块文字（取实体名称首字，如「李」「蓝」） */
  avatarText?: string;
  /** 主标题（实体名称，发布到顶栏展示，页面内不再重复渲染） */
  title: ReactNode;
  /** 标题右侧状态标签区（StatusTag / EnumStatusTag 等） */
  tags?: ReactNode;
  /** 右侧操作区（1 个主操作 + 1 个危险操作） */
  actions?: ReactNode;
  /** 返回回调（可选，不传则不渲染返回按钮） */
  onBack?: () => void;
}

/**
 * 详情页页头身份区：返回按钮 + 首字块 + 状态标签 + 操作区。
 * 标题由顶栏统一展示（唯一标题源），页内不再重复标题与说明，避免信息冗余。
 */
export default function DetailHeader({
  avatarText,
  title,
  tags,
  actions,
  onBack,
}: DetailHeaderProps) {
  useTopbarTitle(title);
  const headRef = usePageHeadSticky<HTMLDivElement>();

  return (
    <div className="ux-page-head ux-detail-head" ref={headRef}>
      {onBack && (
        <Tooltip title="返回">
          <Button
            icon={<ArrowLeftOutlined />}
            type="text"
            onClick={onBack}
            aria-label="返回"
            style={{ marginTop: 2 }}
          />
        </Tooltip>
      )}
      {avatarText && <div className="ux-detail-avatar">{avatarText}</div>}
      <div style={{ minWidth: 0, flex: 1 }}>
        {tags && (
          <span
            style={{
              display: 'inline-flex',
              gap: 6,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            {tags}
          </span>
        )}
      </div>
      {actions && (
        <div
          className="ux-detail-actions"
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
