import { Button, type ButtonProps } from 'antd-mobile';
import { useContext } from 'react';
import { FormOwnerContext } from './DetailPageFrame/footer-context';

/** 全屏页底部通过原生 form 属性提交所属表单；内联表单沿用原按钮样式。 */
export default function FormSubmit(props: ButtonProps) {
  const owner = useContext(FormOwnerContext);
  return (
    <Button
      {...props}
      {...(owner &&
        ({ form: owner, block: true, size: 'large', fill: 'solid' } as const))}
      type="submit"
    />
  );
}
