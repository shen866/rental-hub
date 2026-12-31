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
}: {
  apartmentId: string;
  title: string;
  subject: string;
  impact: string;
  target: string;
  remove: (request: RequestInit) => Promise<unknown>;
  done?: () => void;
  disabled?: boolean;
  trigger?: 'button' | 'grid';
}) {
  const { can, scope, label } = useScope();
  const client = useQueryClient();
  const success = useSuccess();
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
  const triggerProps = {
    disabled: disabled || write.isPending,
    onClick: () => {
      write.reset();
      confirm(identity);
    },
  };
  return (
    <>
      {trigger === 'grid' ? (
        <ActionGridButton danger icon="Trash" label={title} {...triggerProps} />
      ) : (
        <Button
          appearance="plain"
          className="tw:not-first:mt-md"
          tone="danger"
          {...triggerProps}
        >
          {title}
        </Button>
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
