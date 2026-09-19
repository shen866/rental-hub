import { Button, Popconfirm } from 'antd';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';

interface ConfirmButtonProps {
  /** 确认弹窗标题 */
  title: string;
  /** 确认弹窗说明（可选） */
  description?: string;
  /** 确认回调 */
  onConfirm: () => void | Promise<unknown>;
  /** 危险操作样式（红色） */
  danger?: boolean;
  /** 按钮形态：默认小按钮 / antd link 小按钮 */
  variant?: 'default' | 'link';
  /** 按钮尺寸，默认 small 以适配表格操作列；工具栏等场景显式传 middle */
  size?: 'small' | 'middle' | 'large';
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
  variant = 'default',
  size = 'small',
  okText = '确认',
  cancelText = '取消',
  children,
}: ConfirmButtonProps) {
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);

  const handleConfirm = () => {
    if (pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setPending(true);
    void Promise.resolve(onConfirm()).finally(() => {
      pendingRef.current = false;
      setPending(false);
    });
  };

  return (
    <Popconfirm
      title={title}
      description={description}
      onConfirm={handleConfirm}
      okText={okText}
      cancelText={cancelText}
    >
      {variant === 'link' ? (
        <Button type="link" danger={danger} size={size} loading={pending}>
          {children}
        </Button>
      ) : (
        <Button danger={danger} size={size} loading={pending}>
          {children}
        </Button>
      )}
    </Popconfirm>
  );
}
