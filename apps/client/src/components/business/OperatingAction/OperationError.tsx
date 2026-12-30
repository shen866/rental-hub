import { ApiError } from '@rental-hub/api-client';
import { useEffect } from 'react';
import { useScope } from '../../../auth/useScope';
import { useFeedback } from '../../ui/FeedbackProvider/FeedbackProvider';
import ActionError from './ActionError';
import { errorPresentation } from '../errorPresentation';
/**
 * 经营请求的默认提示与刷新策略。已知的 4xx 错误走短提示，其余错误提供刷新核对。
 * 文案与 Notice 共用 errorPresentation；requireRefresh 时已知错误也保留刷新入口。
 *
 * @example
 * ```tsx
 * <OperationError error={error} requireRefresh />
 * ```
 */
export default function OperationError({
  error,
  requireRefresh = false,
}: {
  error: unknown;
  requireRefresh?: boolean;
}) {
  const { refresh } = useScope();
  const feedback = useFeedback();
  const known =
    error instanceof ApiError && error.status < 500 && error.status !== 409;
  useEffect(() => {
    if (known) feedback(errorPresentation(error), 'error');
  }, [known, error, feedback]);
  if (!error || (known && !requireRefresh)) return null;
  return (
    <ActionError
      message={
        known
          ? undefined
          : error instanceof ApiError && error.status === 409
            ? errorPresentation(error)
            : '未能确认结果，请刷新核对后再操作。'
      }
      retry={refresh}
    />
  );
}
