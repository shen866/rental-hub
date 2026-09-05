import { Card } from 'antd';
import type { CSSProperties, ReactNode } from 'react';

interface PageCardProps {
  /** 卡片标题（可选，不传则不渲染头部） */
  title?: ReactNode;
  /** 头部右侧扩展区 */
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyStyle?: CSSProperties;
  style?: CSSProperties;
}

/**
 * 内容卡片：统一提供页面区块间距，其余外观使用 antd Card 默认样式。
 */
export default function PageCard({
  title,
  extra,
  children,
  className,
  bodyStyle,
  style,
}: PageCardProps) {
  return (
    <Card
      title={title}
      extra={extra}
      className={className}
      styles={{ body: bodyStyle }}
      style={{ marginBottom: 16, ...style }}
    >
      {children}
    </Card>
  );
}
