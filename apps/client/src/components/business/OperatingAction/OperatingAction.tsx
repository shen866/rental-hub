import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSuccess } from '../../ui';
import { Action, type ActionProps } from './Action';
import OperationError from './OperationError';
import { useOperatingWrite, type OperatingWrite } from './useOperatingWrite';

/**
 * 业务操作表单。公寓写入由经营会话授权，提交前可确认，成功后重置输入。
 * 失败时保留原表单核对；幂等标识、经营请求上下文和查询刷新由内部统一处理。
 *
 * @example
 * ```tsx
 * <OperatingAction id={apartmentId} title="保存示例" run={run} confirm="确认保存？">
 *   <Amount />
 * </OperatingAction>
 * ```
 */
export function OperatingAction({
  id,
  run,
  posting,
  invalidate,
  done,
  ...form
}: OperatingWrite &
  Pick<
    ActionProps,
    | 'onChange'
    | 'inline'
    | 'hidden'
    | 'title'
    | 'children'
    | 'confirm'
    | 'disabled'
    | 'submitDisabled'
  > & {
    done?: () => void;
  }) {
  const success = useSuccess();
  const [version, reset] = useState(0);
  const execute = useOperatingWrite({ id, run, posting, invalidate });
  const write = useMutation({
    mutationFn: execute,
    onSuccess(submitted) {
      if (!submitted) return;
      success(form.title.replace(/^确认/, '') + '成功');
      reset((v) => v + 1);
      done?.();
    },
  });
  return (
    <Action
      key={version}
      {...form}
      busy={write.isPending}
      onSubmit={write.mutate}
      onChange={() => {
        write.reset();
        form.onChange?.();
      }}
      error={<OperationError error={write.error} />}
    />
  );
}
