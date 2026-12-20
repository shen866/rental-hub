import type { ComponentProps, ReactNode } from 'react';

type Box = ComponentProps<'div'>;
export function CardGrid(props: Box) {
  return <div className="cards" {...props} />;
}
export function Toolbar(props: Box) {
  return <div className="line toolbar" {...props} />;
}
export function FieldPair(props: Box) {
  return <div className="pair" {...props} />;
}
export function Card({
  as: Root = 'article',
  stack,
  children,
  ...props
}: Omit<ComponentProps<'article'>, 'ref'> & {
  as?: 'article' | 'section' | 'div';
  stack?: boolean;
}) {
  return (
    <Root className={stack ? 'card stack' : 'card'} {...props}>
      {children}
    </Root>
  );
}
export function LoadingState({ children }: { children: ReactNode }) {
  return (
    <section className="card notice" role="status" aria-live="polite">
      <span className="activity" aria-hidden />
      {children}
    </section>
  );
}
