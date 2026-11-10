import type { ReactNode } from 'react';

export type TodoTone = 'red' | 'amber' | 'blue' | 'green';

interface TodoItemProps {
  tone: TodoTone;
  icon: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  goText?: string;
  onClick?: () => void;
  hidden?: boolean;
}

/** 待办条目：图标块 + 主标题 + 辅助说明 + 跳转引导，点击整行触发 */
export default function TodoItem({
  tone,
  icon,
  title,
  sub,
  goText = '去办理 →',
  onClick,
  hidden,
}: TodoItemProps) {
  if (hidden) return null;
  return (
    <div className="ux-todo-item" onClick={onClick}>
      <div className={`t-ic ${tone}`}>{icon}</div>
      <div className="t-main">
        <div className="t-title">{title}</div>
        {sub && <div className="t-sub">{sub}</div>}
      </div>
      {goText && <span className="t-go">{goText}</span>}
    </div>
  );
}
