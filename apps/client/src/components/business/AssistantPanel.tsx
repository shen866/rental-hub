import { Button } from '../ui/Controls';
import { Card } from '../ui/Layout';
import { TextArea } from '../ui/Structure';
type Message = {
  id: string;
  author: '用户' | '助手';
  text: string;
  review?: string;
};
/** 当前范围的消息和草稿由外层会话持有，业务动作仅跳转至核对页。 */
export function AssistantPanel({
  scope,
  messages,
  draft,
  onDraft,
  onSend,
  onReview,
  onBack,
  busy,
}: {
  scope: string;
  messages: Message[];
  draft: string;
  onDraft: (text: string) => void;
  onSend: (text: string) => void;
  onReview: (id: string) => void;
  onBack: () => void;
  busy?: boolean;
}) {
  return (
    <section className="stack">
      <div className="between">
        <strong>小栖 · {scope}</strong>
        <Button variant="link" onClick={onBack}>
          返回工作台
        </Button>
      </div>
      <div role="log" className="stack">
        {messages.map((m) => (
          <Card stack key={m.id}>
            <small>{m.author}</small>
            <p>{m.text}</p>
            {m.review && (
              <Button variant="link" onClick={() => onReview(m.id)}>
                {m.review} · 前往核对
              </Button>
            )}
          </Card>
        ))}
      </div>
      <TextArea
        label="提问"
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
      />
      <Button
        disabled={busy || !draft.trim()}
        onClick={() => onSend(draft.trim())}
      >
        {busy ? '回复中…' : '发送'}
      </Button>
    </section>
  );
}
