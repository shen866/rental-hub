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
import fieldStyles from './FieldControls.module.css';

export const wheelPickerStyle = {
  height: 'min(300px, calc(75dvh - env(safe-area-inset-bottom, 0px)))',
};

export const Input = forwardRef<InputRef, InputProps>(function Input(
  { className = '', ...props },
  ref,
) {
  return (
    <AntInput
      {...props}
      ref={ref}
      className={`${fieldStyles.fieldInput} ${className}`}
    />
  );
});

export const TextArea = forwardRef<TextAreaRef, TextAreaProps>(
  function TextArea({ className = '', ...props }, ref) {
    return (
      <AntTextArea
        {...props}
        ref={ref}
        className={`${fieldStyles.fieldTextarea} ${className}`}
      />
    );
  },
);

export function SearchBar({
  className = '',
  ...props
}: ComponentProps<typeof AntSearchBar>) {
  return (
    <AntSearchBar
      {...props}
      className={`${fieldStyles.fieldSearch} ${className}`}
    />
  );
}

export function Selector<Value extends string | number>({
  className = '',
  ...props
}: SelectorProps<Value>) {
  return (
    <AntSelector
      {...props}
      className={`${fieldStyles.fieldSelector} ${className}`}
    />
  );
}

export const Tabs = Object.assign(
  ({ className = '', ...props }: ComponentProps<typeof AntTabs>) => (
    <AntTabs {...props} className={`${fieldStyles.fieldTabs} ${className}`} />
  ),
  { Tab: AntTabs.Tab },
);
