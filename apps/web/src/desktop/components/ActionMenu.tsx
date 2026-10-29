import { MoreOutlined } from '@ant-design/icons';
import { App, Button, Dropdown } from 'antd';
import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';

export interface ActionMenuItem {
  key: string;
  label: ReactNode;
  onClick: () => void | Promise<unknown>;
  /** 危险操作：菜单项标红，配合 confirm 时确认按钮也为红色 */
  danger?: boolean;
  /** 需要二次确认的操作提供确认文案（Dropdown 内无法挂 Popconfirm，用 Modal 确认） */
  confirm?: { title: string; description?: string; okText?: string };
}

interface ActionMenuProps {
  /** 收纳进「更多」的操作项 */
  items: ActionMenuItem[];
}

/**
 * 表格操作列「更多」下拉：操作按钮超过三个时，收纳不常用的操作。
 * 危险操作通过 confirm 配置二次确认弹窗。
 */
export default function ActionMenu({ items }: ActionMenuProps) {
  const { modal } = App.useApp();

  const runItem = (key: string) => {
    const item = items.find((i) => i.key === key);
    if (!item) {
      return;
    }
    if (item.confirm) {
      modal.confirm({
        title: item.confirm.title,
        content: item.confirm.description,
        okText: item.confirm.okText ?? '确认',
        cancelText: '取消',
        okButtonProps: { danger: item.danger },
        onOk: item.onClick,
      });
      return;
    }
    void item.onClick();
  };

  const menu: MenuProps = {
    items: items.map(({ key, label, danger }) => ({ key, label, danger })),
    onClick: ({ key, domEvent }) => {
      domEvent.stopPropagation();
      runItem(key);
    },
  };

  return (
    <Dropdown menu={menu} trigger={['click']} placement="bottomRight">
      <Button
        type="link"
        size="small"
        icon={<MoreOutlined />}
        title="更多操作"
        aria-label="更多操作"
      />
    </Dropdown>
  );
}
