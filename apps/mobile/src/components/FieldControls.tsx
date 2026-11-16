import {
  Input as AntInput,
  SearchBar as AntSearchBar,
  Selector as AntSelector,
  Tabs as AntTabs,
  TextArea as AntTextArea,
  type InputProps,
  type InputRef,
  type SelectorProps,
  type TextAreaProps,
  type TextAreaRef,
} from 'antd-mobile';
import { forwardRef, type ComponentProps } from 'react';

export const Input = forwardRef<InputRef, InputProps>(function Input(
  { className = '', ...props },
  ref,
) {
  return (
    <AntInput {...props} ref={ref} className={`field-input ${className}`} />
  );
});

export const TextArea = forwardRef<TextAreaRef, TextAreaProps>(
  function TextArea({ className = '', ...props }, ref) {
    return (
      <AntTextArea
        {...props}
        ref={ref}
        className={`field-textarea ${className}`}
      />
    );
  },
);

export function SearchBar({
  className = '',
  ...props
}: ComponentProps<typeof AntSearchBar>) {
  return <AntSearchBar {...props} className={`field-search ${className}`} />;
}

export function Selector<Value extends string | number>({
  className = '',
  ...props
}: SelectorProps<Value>) {
  return <AntSelector {...props} className={`field-selector ${className}`} />;
}

export const Tabs = Object.assign(
  ({ className = '', ...props }: ComponentProps<typeof AntTabs>) => (
    <AntTabs {...props} className={`field-tabs ${className}`} />
  ),
  { Tab: AntTabs.Tab },
);
