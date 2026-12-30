import { clsx } from 'clsx';
import { type ComponentProps } from 'react';
import { stackLayoutClasses } from '../../components/ui/styles';
import styles from './SignBody.module.css';

export function SignBody(props: ComponentProps<'div'>) {
  return (
    <div
      className={clsx(
        stackLayoutClasses,
        styles.body,
        'tw:gap-(--panel-gap) tw:flex-1 tw:overflow-auto tw:scroll-p-lg',
        'tw:min-h-0 tw:py-(--panel-gap) tw:px-(--panel-x)',
      )}
      {...props}
    />
  );
}
