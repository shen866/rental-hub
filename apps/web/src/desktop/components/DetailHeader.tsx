import type { ReactNode } from 'react';
import { Button, Tooltip } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { usePageHeadSticky } from '../hooks/useStickyScroll';

interface DetailHeaderProps {
  /** 首字块文字（取实体名称首字，如「李」「蓝」） */
  avatarText?: string;
  /** 主标题（实体名称） */
  title: ReactNode;
  /** 标题右侧状态标签区（StatusTag / EnumStatusTag 等） */
  tags?: ReactNode;
  /** 副标题：关键编号 / 起止日期 / 金额等（等宽字体） */
  sub?: ReactNode;
  /** 右侧操作区（1 个主操作 + 1 个危险操作） */
  actions?: ReactNode;
  /** 返回回调（可选，不传则不渲染返回按钮） */
  onBack?: () => void;
}

/**
 * 详情页页头身份区：返回按钮 + 首字块 + 名称 + 状态标签 + 关键编号副标题 + 操作区。
 * 详情页统一模板「页头身份区 + Tabs」的上半部分，让人 3 秒认出「这是谁」。
 */
export default function DetailHeader({
  avatarText,
  title,
  tags,
  sub,
  actions,
  onBack,
}: DetailHeaderProps) {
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
        <div
          className="ux-page-title"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          {title}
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
        {sub && (
          <div className="ux-page-sub" style={{ marginTop: 4 }}>
            {sub}
          </div>
        )}
      </div>
      {actions && (
        <div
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
