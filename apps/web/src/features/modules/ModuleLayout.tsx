import type { ReactNode } from 'react';
import { DetailHeader, Eyebrow } from '../../components/UI';

export default function ModuleLayout({
  title,
  eyebrow,
  heading,
  description,
  children,
}: {
  title: string;
  eyebrow: string;
  heading?: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="page detail-page module-page">
      <DetailHeader title={title} />
      {(heading || description) && (
        <div className="module-heading">
          <Eyebrow>{eyebrow}</Eyebrow>
          {heading && <h1>{heading}</h1>}
          {description && <p>{description}</p>}
        </div>
      )}
      <div className="module-content">{children}</div>
    </div>
  );
}
