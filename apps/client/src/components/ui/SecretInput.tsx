import type { ComponentProps, SyntheticEvent } from 'react';
import { TextInput } from './TextInput';
import styles from './SecretInput.module.css';

type SecretInputProps = Pick<
  ComponentProps<'input'>,
  'name' | 'required' | 'pattern' | 'title' | 'maxLength'
> & { label: string };

function preventExport(event: SyntheticEvent) {
  event.preventDefault();
}

/** 非账号凭证。浏览器不支持文本遮挡时保留原生密码框，避免明文显示。 */
export function SecretInput(props: SecretInputProps) {
  const canMask = globalThis.CSS?.supports?.('-webkit-text-security', 'disc');
  return (
    <TextInput
      {...props}
      type={canMask ? 'text' : 'password'}
      className={styles.masked}
      autoComplete="off"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      data-1p-ignore="true"
      data-lpignore="true"
      onCopy={preventExport}
      onCut={preventExport}
      onDragStart={preventExport}
    />
  );
}
