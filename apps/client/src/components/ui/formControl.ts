import { clsx } from 'clsx';
import {
  createContext,
  useState,
  useContext,
  useRef,
  useLayoutEffect,
  type FormEvent,
  type InvalidEvent,
  type RefObject,
} from 'react';

export const backingClasses = clsx(
  'tw:absolute tw:top-0 tw:left-0 tw:pointer-events-none',
  'tw:opacity-0 tw:border-0',
  'tw:size-px tw:p-0 tw:min-h-0',
);
export const panelClasses = 'tw:relative tw:min-w-0';
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export const FieldChange = createContext<(() => void) | undefined>(undefined);
export const FormOwner = createContext<string | null | undefined>(undefined);
export const FooterForm = createContext<string | undefined>(undefined);
export const FieldsDisabled = createContext(false);
export const Stepped = createContext(false);
export const StepInvalid = createContext(false);
export const CheckStep = createContext<(() => void) | undefined>(undefined);

/** 分步输入按原生约束显示错误，保留浏览器对特殊字段的校验消息。 */
function message(field: Control) {
  const v = field.validity;
  if (!field.willValidate || v.valid) return '';
  if (v.badInput) return '请输入有效数字';
  if (v.valueMissing)
    return field instanceof HTMLSelectElement ? '请选择一项' : '请填写此项';
  if (v.patternMismatch && field instanceof HTMLInputElement)
    return field.type === 'tel'
      ? '请输入正确的手机号'
      : field.value.trim()
        ? '请输入符合格式的内容'
        : '不能只输入空格';
  if (field instanceof HTMLInputElement) {
    if (v.rangeUnderflow) return '不能小于 ' + field.min;
    if (v.rangeOverflow) return '不能大于 ' + field.max;
    if (v.stepMismatch && Number(field.step) === 0.01)
      return '最多保留两位小数';
    if (
      v.stepMismatch &&
      field.type === 'number' &&
      (!field.step || field.step === '1')
    )
      return '请输入整数';
  }
  return field.validationMessage;
}

/** 接管原生校验提示；复合控件的隐藏输入可传入可见触发器。 */
export function useValidation(trigger?: RefObject<HTMLElement | null>) {
  const [error, set] = useState('');
  const check = useContext(CheckStep);
  const field = useRef<Control | null>(null);
  const touched = useRef(false);
  const lastValid = useRef<boolean | undefined>(undefined);
  // 关联字段可能改变当前控件的上下限，按更新后的 DOM 再检查一次。
  useLayoutEffect(() => {
    if (!check || !field.current) return;
    if (touched.current || field.current.value) set(message(field.current));
    const valid = !field.current.willValidate || field.current.validity.valid;
    if (lastValid.current !== valid || trigger) check();
    lastValid.current = valid;
  });
  function touch() {
    touched.current = true;
    if (!check) set('');
  }
  return {
    error,
    handlers: {
      ref: (node: Control | null) => {
        field.current = node;
      },
      onInvalid(e: InvalidEvent<Control>) {
        e.preventDefault();
        set(
          check ? message(e.currentTarget) : e.currentTarget.validationMessage,
        );
        if (
          e.currentTarget.form?.querySelector(
            'input:invalid,select:invalid,textarea:invalid',
          ) === e.currentTarget
        )
          (trigger?.current ?? e.currentTarget).focus();
      },
      onInput(e: FormEvent<Control>) {
        field.current = e.currentTarget;
        touch();
        if (check) {
          set(message(e.currentTarget));
          check();
        }
      },
    },
    touch,
  };
}
