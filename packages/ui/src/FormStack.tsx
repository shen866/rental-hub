import {
  FieldChange,
  FormOwner,
  CheckStep,
  StepInvalid,
  Stepped,
} from './formControl';
import {
  useCallback,
  useId,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { stackClasses } from './layoutStyles';

/**
 * 表单布局。整个办理任务由一个表单提交。
 * 分步抽屉自动启用即时校验，独立步骤传 step，外置按钮通过 onValidityChange 同步。
 * 抽屉内用 DrawerFooter 包裹操作，Button 自动关联表单，hidden 时移除对应底栏。
 * className 默认使用垂直堆叠，特殊页面布局由调用方自己的样式负责。
 *
 * @example
 * ```tsx
 * <FormStack onSubmit={submit}>{fields}{footer}</FormStack>
 * ```
 */
export function FormStack({
  className = stackClasses,
  step,
  onEdit,
  onValidityChange,
  ...props
}: ComponentProps<'form'> & {
  step?: boolean;
  /** 同时跟踪原生输入和日期、选择等组合控件。 */
  onEdit?: () => void;
  onValidityChange?: (valid: boolean) => void;
}) {
  const inherited = useContext(FieldChange);
  const stepped = useContext(Stepped);
  const active = stepped || step || !!onValidityChange;
  const form = useRef<HTMLFormElement>(null);
  const [invalid, setInvalid] = useState(false);
  const generatedId = useId();
  const check = useCallback(() => {
    if (!form.current) return;
    const blocked = form.current.matches(':invalid');
    setInvalid(blocked);
    onValidityChange?.(!blocked);
  }, [onValidityChange]);
  useLayoutEffect(() => {
    if (active) check();
  });
  const id = props.id ?? generatedId;
  const element = (
    <form
      className={className}
      onChangeCapture={onEdit}
      {...props}
      id={id}
      ref={active ? form : props.ref}
    />
  );
  const fields = (
    <FieldChange value={onEdit ?? inherited}>{element}</FieldChange>
  );
  return (
    <FormOwner value={props.hidden ? null : id}>
      {active ? (
        <CheckStep value={check}>
          <StepInvalid value={invalid}>{fields}</StepInvalid>
        </CheckStep>
      ) : (
        fields
      )}
    </FormOwner>
  );
}
