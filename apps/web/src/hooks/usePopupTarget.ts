import { useLayoutEffect, useState } from 'react';

export type PopupTransition = {
  visible: boolean;
  afterClose: () => void;
};

/** 保留本次弹层的目标直到退场结束，以便关闭期间继续显示原记录。索引 0 也是有效目标。 */
export default function usePopupTarget<T>(
  requested: T | false | null | undefined,
) {
  const target = requested === false ? null : (requested ?? null);
  const [retained, setRetained] = useState<T | null>(null);
  useLayoutEffect(() => {
    if (target !== null) setRetained(() => target);
  }, [target]);

  const transition: PopupTransition = {
    visible: target !== null,
    afterClose: () => {
      if (target === null) setRetained(null);
    },
  };
  return [target ?? retained, transition] as const;
}
