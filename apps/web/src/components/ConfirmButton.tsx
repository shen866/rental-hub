import { Button, Popconfirm } from 'antd';
import type { ReactNode } from 'react';

interface ConfirmButtonProps {
  /** 确认弹窗标题 */
  title: string;
  /** 确认弹窗说明（可选） */
  description?: string;
  /** 确认回调 */
  onConfirm: () => void;
  /** 危险操作样式（红色） */
  danger?: boolean;
  /** 按钮形态：ux 原型按钮（默认）/ antd link 小按钮 */
  variant?: 'ux' | 'link';
  /** 确认按钮文案，默认「确认」 */
  okText?: string;
  /** 取消按钮文案，默认「取消」 */
  cancelText?: string;
  children: ReactNode;
}

/** 危险操作按钮：Popconfirm 二次确认 + 统一按钮样式 */
export default function ConfirmButton({
  title,
  description,
  onConfirm,
  danger = false,
  variant = 'ux',
  okText = '确认',
  cancelText = '取消',
  children,
}: ConfirmButtonProps) {
  return (
    <Popconfirm
      title={title}
      description={description}
      onConfirm={onConfirm}
      okText={okText}
      cancelText={cancelText}
    >
      {variant === 'link' ? (
        <Button type="link" size="small" danger={danger}>
          {children}
        </Button>
      ) : (
        <button type="button" className={`ux-btn sm${danger ? ' danger' : ''}`}>
          {children}
        </button>
      )}
    </Popconfirm>
  );
}
