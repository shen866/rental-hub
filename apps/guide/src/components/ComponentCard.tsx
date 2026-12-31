import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { Entry } from './catalog';
import { Preview } from './Preview';

/** 缩略图按容器缩放，键盘只聚焦到进入完整示例的链接。 */
export const ComponentCard = memo(function ComponentCard({
  entry,
}: {
  entry: Entry;
}) {
  const { name, title, demo } = entry;
  const stage = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const box = stage.current;
    const content = preview.current;
    const observer = new ResizeObserver(() => {
      if (!box.clientWidth) return;
      setScale(
        Math.min(
          1,
          (box.clientWidth - 28) / Math.max(1, content.scrollWidth),
          (box.clientHeight - 26) / Math.max(1, content.scrollHeight),
        ),
      );
    });
    observer.observe(box);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);
  return (
    <article data-component={name}>
      <h3>
        <a href={'#' + name} title={name + ' ' + title}>
          {name} {title}
        </a>
      </h3>
      <div className="stage" ref={stage} inert>
        <div
          className="preview"
          ref={preview}
          style={{ transform: 'scale(' + scale + ')' }}
        >
          <Preview name={name} group={demo} thumbnail />
        </div>
      </div>
    </article>
  );
});
