import {
  createContext,
  useState,
  type InvalidEvent,
  type RefObject,
} from 'react';

export const backingClasses =
  'tw:absolute tw:top-0 tw:left-0 tw:opacity-0 tw:size-px tw:p-0 tw:min-h-0 tw:pointer-events-none tw:border-0';
export const panelClasses = 'tw:relative tw:min-w-0';
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export const FieldChange = createContext<(() => void) | undefined>(undefined);
/** 接管原生校验提示；复合控件的隐藏输入可传入可见触发器。 */
export function useValidation(trigger?: RefObject<HTMLElement | null>) {
  const [error, set] = useState('');
  return {
    error,
    handlers: {
      onInvalid(e: InvalidEvent<Control>) {
        e.preventDefault();
        set(e.currentTarget.validationMessage);
        if (
          e.currentTarget.form?.querySelector(
            'input:invalid,select:invalid,textarea:invalid',
          ) === e.currentTarget
        )
          (trigger?.current ?? e.currentTarget).focus();
      },
      onInput() {
        set('');
      },
    },
    clear: () => set(''),
  };
}
