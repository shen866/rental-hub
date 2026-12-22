import { type ComponentProps } from 'react';
import { stackClasses } from './layoutStyles';

/**
 * 表单布局。整个办理任务由一个表单提交。
 * 绑定 onSubmit，放入字段和提交按钮，避免嵌套表单。
 * className 默认使用垂直堆叠，特殊页面布局由调用方自己的样式负责。
 *
 * @example
 * ```tsx
 * <FormStack onSubmit={submit}>{fields}{footer}</FormStack>
 * ```
 */
export function FormStack({
  className = stackClasses,
  ...props
}: ComponentProps<'form'>) {
  return <form className={className} {...props} />;
}
