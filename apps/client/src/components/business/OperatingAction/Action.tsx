import { FieldChange } from '../../ui/formControl';
import {
  Fragment,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  DrawerFooter,
  Button,
  FieldStack,
  FormStack,
  useConfirmation,
  useDrawerBusy,
} from '../../ui';

export type ActionProps = {
  inline?: boolean;
  /** 返回上一步时保留表单和输入，隐藏对应底栏。 */
  hidden?: boolean;
  title: string;
  children?: ReactNode;
  confirm?: string;
  disabled?: boolean;
  /** 仅限制提交，保留表单输入。 */
  submitDisabled?: boolean;
  busy?: boolean;
  onSubmit: (data: FormData) => void;
  onChange?: () => void;
  error?: ReactNode;
};
/** 保存提交快照并在确认后交给调用方，表单不依赖路由、公寓会话或请求库。 */
export function Action({
  inline,
  hidden,
  title,
  children,
  confirm,
  disabled = false,
  submitDisabled = false,
  busy = false,
  onSubmit,
  onChange,
  error,
}: ActionProps) {
  const Actions = inline ? Fragment : DrawerFooter;
  const ask = useConfirmation();
  const [asking, setAsking] = useState(false);
  const confirming = useRef(false);
  const pending = busy || asking;
  useDrawerBusy(pending);
  /** 操作被禁用或表单已卸载时，放弃排队中的确认结果。 */
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (hidden || pending || disabled || submitDisabled || confirming.current)
      return;
    const form = e.currentTarget;
    const data = new FormData(form);
    if (confirm) {
      confirming.current = true;
      setAsking(true);
      try {
        if (
          !(await ask(confirm, { title, action: title, danger: true })) ||
          !form.isConnected ||
          form.getAttribute('aria-disabled') === 'true' ||
          form.dataset.submitDisabled === 'true'
        )
          return;
      } finally {
        confirming.current = false;
        setAsking(false);
      }
    }
    onSubmit(data);
  }
  return (
    <FormStack
      hidden={hidden}
      aria-disabled={hidden || disabled}
      data-submit-disabled={submitDisabled}
      onSubmit={(e) => void submit(e)}
      onChange={() => {
        if (!pending) onChange?.();
      }}
    >
      <FieldStack disabled={hidden || pending || disabled}>
        <FieldChange value={pending ? undefined : onChange}>
          {children}
        </FieldChange>
        <Actions>
          <Button
            type="submit"
            disabled={submitDisabled}
            appearance={confirm ? 'plain' : 'primary'}
            tone={confirm ? 'danger' : 'default'}
          >
            {title}
          </Button>
        </Actions>
      </FieldStack>
      {error}
    </FormStack>
  );
}
