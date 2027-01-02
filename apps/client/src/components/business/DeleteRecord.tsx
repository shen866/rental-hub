import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import {
  ActionGridButton,
  Button,
  ConfirmationDialog,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import OperationError from './OperatingAction/OperationError';

/** 确认期间目标或影响范围变化时，必须重新核对。成功后先退出已删除的详情，再刷新经营数据。 */
export function DeleteRecord({
  apartmentId,
  title,
  subject,
  impact,
  target,
  remove,
  done,
  disabled,
  trigger,
  standalone = false,
}: {
  apartmentId: string;
  title: string;
  subject: string;
  impact: string;
  target: string;
  remove: (request: RequestInit) => Promise<unknown>;
  done?: () => void;
  disabled?: boolean;
  /** 读数等不能连带删除收付款的对象。 */
  standalone?: boolean;
  trigger?: 'button' | 'grid';
}) {
  const { can, scope, label } = useScope();
  const client = useQueryClient();
  const success = useSuccess();
  const [reviewTarget, review] = useState<string>();
  const [confirmedTarget, confirm] = useState<string>();
  const identity = JSON.stringify([apartmentId, target, subject, impact]);
  const write = useMutation({
    mutationFn: async () => remove((await scope.enter(apartmentId)).request),
    onSuccess() {
      confirm(undefined);
      success(title + '成功');
      done?.();
      void client.invalidateQueries({ queryKey: scope.queryKey });
    },
  });
  useDrawerBusy(write.isPending);
  if (!can(apartmentId, 'data:purge')) return null;
  const triggerLabel = standalone ? title : '误录处理';
  const triggerProps = {
    disabled: disabled || write.isPending,
    onClick: () => {
      write.reset();
      if (standalone) confirm(identity);
      else review(identity);
    },
  };
  return (
    <>
      {trigger === 'grid' ? (
        <ActionGridButton
          danger
          icon="Trash"
          label={triggerLabel}
          {...triggerProps}
        />
      ) : (
        <Button
          appearance="plain"
          className="tw:not-first:mt-md"
          tone="danger"
          {...triggerProps}
        >
          {triggerLabel}
        </Button>
      )}
      {reviewTarget === identity && !disabled && (
        <ConfirmationDialog
          label="核对误录范围"
          subject={label(apartmentId) + ' · ' + subject}
          action="确属误录，核对删除"
          danger
          onClose={() => review(undefined)}
          onConfirm={() => {
            review(undefined);
            confirm(identity);
          }}
        >
          <p>
            收付款登记有误，请找原流水冲正。实际退钱请从原收款退款，预订退款请办理取消预订。
          </p>
          <Link
            className="tw:text-accent tw:block tw:py-md"
            to="/bills?view=flows"
            onClick={() => review(undefined)}
          >
            查找原收付款流水
          </Link>
          <p className="tw:wrap-anywhere">
            只有整项业务及关联记录都属误录时才可清理。{impact}
          </p>
        </ConfirmationDialog>
      )}
      {confirmedTarget === identity && !disabled && (
        <ConfirmationDialog
          label={title}
          subject={label(apartmentId) + ' · ' + subject}
          action="永久删除"
          danger
          busy={write.isPending}
          onClose={() => confirm(undefined)}
          onConfirm={() => {
            if (!write.isPending) write.mutate();
          }}
        >
          <p className="tw:wrap-anywhere">{impact}删除后无法恢复。</p>
          <OperationError error={write.error} />
        </ConfirmationDialog>
      )}
    </>
  );
}
