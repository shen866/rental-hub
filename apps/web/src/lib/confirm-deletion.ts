import type { ReactNode } from 'react';
import { Dialog } from 'antd-mobile';

/** 取消或关闭对话框时返回 false，只有危险操作按钮会确认删除。 */
export function confirmDeletion(
  title: string,
  content: ReactNode,
  confirmText = '永久删除',
) {
  const trigger = document.activeElement;
  return new Promise<boolean>((resolve) => {
    Dialog.show({
      title,
      'aria-label': title,
      content,
      closeOnAction: true,
      afterShow: () => {
        document
          .querySelector<HTMLButtonElement>(
            `[role="dialog"][aria-label="${CSS.escape(title)}"] button`,
          )
          ?.focus({ preventScroll: true });
      },
      afterClose: () => {
        if (trigger instanceof HTMLElement && trigger.isConnected)
          trigger.focus({ preventScroll: true });
        resolve(false);
      },
      actions: [
        [
          { key: 'cancel', text: '取消', onClick: () => resolve(false) },
          {
            key: 'delete',
            text: confirmText,
            danger: true,
            bold: true,
            style: {
              backgroundColor: 'var(--adm-color-danger)',
              color: 'var(--adm-color-text-light-solid)',
            },
            onClick: () => resolve(true),
          },
        ],
      ],
    });
  });
}
