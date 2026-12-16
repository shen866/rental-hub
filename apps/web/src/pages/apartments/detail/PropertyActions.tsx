import { Button } from 'antd-mobile';
import { useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CompactTaskOverlay from '../../../components/CompactTaskOverlay';
import { PageFooterContext } from '../../../components/DetailPageLayout/footer-context';

type Action = { text: string; run: () => void; danger?: boolean };

/** 档案与合同共用固定底栏，菜单关闭后按最新权限执行所选操作。 */
export default function PropertyActions({
  label,
  actions,
  primary = false,
  pending = false,
}: {
  label: string;
  actions: (Action | false)[];
  primary?: boolean;
  pending?: boolean;
}) {
  const footer = useContext(PageFooterContext);
  const [visible, setVisible] = useState(false);
  const selected = useRef<string | undefined>(undefined);
  const available = actions.filter((action) => action !== false);
  const direct =
    available.length === 1 && !available[0].danger ? available[0] : undefined;

  function afterClose() {
    const choice = available.find((action) => action.text === selected.current);
    selected.current = undefined;
    if (!pending) choice?.run();
  }

  if (!footer || !available.length) return null;
  return (
    <>
      {createPortal(
        <Button
          block
          color="primary"
          fill={primary ? 'solid' : 'outline'}
          className={primary ? 'row-start-1 order-last' : 'row-start-1'}
          loading={pending}
          disabled={pending}
          aria-haspopup={direct ? undefined : 'dialog'}
          onClick={direct ? direct.run : () => setVisible(true)}
        >
          {direct?.text ?? label}
        </Button>,
        footer,
      )}
      <CompactTaskOverlay
        label={label}
        visible={visible}
        onClose={() => setVisible(false)}
        afterClose={afterClose}
      >
        <div className="grid gap-2">
          {available.map(({ text, danger }) => (
            <Button
              key={text}
              color={danger ? 'danger' : 'default'}
              fill="none"
              disabled={pending}
              onClick={() => {
                selected.current = text;
                setVisible(false);
              }}
            >
              {text}
            </Button>
          ))}
          <Button onClick={() => setVisible(false)}>取消</Button>
        </div>
      </CompactTaskOverlay>
    </>
  );
}
