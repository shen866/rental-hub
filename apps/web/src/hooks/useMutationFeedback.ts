import { App } from 'antd';
import { getErrorMessage } from '../lib/http';

interface MutationSuccessOptions {
  closeModal?: () => void;
  refetch?: () => void;
}

export function useMutationFeedback() {
  const { message } = App.useApp();

  const onSuccess = (
    successMessage: string,
    options?: MutationSuccessOptions,
  ) => {
    return () => {
      message.success(successMessage);
      options?.closeModal?.();
      options?.refetch?.();
    };
  };

  const onError = () => {
    return (error: unknown) => {
      message.error(getErrorMessage(error));
    };
  };

  return { onSuccess, onError };
}
