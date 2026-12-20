import type { ComponentProps } from 'react';
type Input = ComponentProps<'input'>;
export function TextInput(props: Input) {
  return <input {...props} />;
}
export function DecimalInput(props: Input) {
  return <input type="number" step="0.01" inputMode="decimal" {...props} />;
}
export function SearchBar(props: Input) {
  return <input type="search" {...props} />;
}
export function CheckGroup(props: ComponentProps<'fieldset'>) {
  return <fieldset {...props} />;
}

export function AmountInput(props: Input) {
  return <DecimalInput {...props} />;
}
