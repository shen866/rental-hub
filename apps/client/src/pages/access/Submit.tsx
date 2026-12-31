import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, Fragment, type ReactNode } from 'react';
import { Notice } from '../../components/business';
import {
  DrawerFooter,
  Button,
  FormStack,
  FieldStack,
  useConfirmation,
  useDrawerBusy,
  useSuccess,
} from '../../components/ui';

/** 表单凭证仅在提交期间读取，完成后刷新服务端状态。 */
export function Submit({
  disabled,
  footer,
  validateOnInput,
  preserveDraft,
  label,
  danger,
  secondary,
  children,
  save,
  confirm,
  done,
  endsSession,
}: {
  disabled?: boolean;
  footer?: boolean;
  validateOnInput?: boolean;
  preserveDraft?: boolean;
  label: string;
  danger?: boolean;
  secondary?: boolean;
  children?: ReactNode;
  save: (form: FormData) => Promise<unknown>;
  confirm?: string | ((form: FormData) => string);
  endsSession?: boolean;
  done?: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const Actions = footer ? DrawerFooter : Fragment;
  const client = useQueryClient(),
    success = useSuccess(),
    ask = useConfirmation();
  const action = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: save,
    onSuccess: async () => {
      if (!endsSession && !preserveDraft) await client.invalidateQueries();
      success(label + '成功');
      done?.();
    },
  });
  useDrawerBusy(action.isPending);
  return (
    <FormStack
      key={revision}
      step={validateOnInput}
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled || action.isPending) return;
        const form = e.currentTarget;
        const data = new FormData(form);
        const submit = () =>
          action.mutate(data, {
            onSuccess: () => {
              if (preserveDraft) return;
              if (validateOnInput) setRevision((v) => v + 1);
              else form.reset();
            },
          });
        if (confirm)
          void ask(
            typeof confirm === 'function' ? confirm(data) : confirm,
          ).then((ok) => {
            if (ok) submit();
          });
        else submit();
      }}
    >
      {children && validateOnInput ? (
        <FieldStack disabled={action.isPending}>{children}</FieldStack>
      ) : (
        children
      )}
      {action.error && <Notice error={action.error} />}
      <Actions>
        <Button
          tone={danger ? 'danger' : 'default'}
          appearance={danger || secondary ? 'soft' : 'primary'}
          type="submit"
          disabled={disabled || action.isPending}
        >
          {action.isPending ? '提交中…' : label}
        </Button>
      </Actions>
    </FormStack>
  );
}
