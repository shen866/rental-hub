import type { SmsPreset } from './smsPresets';
import { Button, Card, Choice, Note, TextInput } from '../../components/ui';
import { parameterSources, type SmsParameter } from './smsParameterMapping';

export function SmsParameters({
  rows,
  change,
  error,
  hint,
}: {
  rows: SmsParameter[];
  change: (rows: SmsParameter[]) => void;
  error: string;
  hint?: SmsPreset;
}) {
  function patch(id: number, changes: Partial<SmsParameter>) {
    change(rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  }
  return (
    <Card stack>
      <div className="tw:flex tw:items-center tw:justify-between">
        <h3>请求参数</h3>
        <Button
          appearance="link"
          icon="Add"
          iconSize={16}
          onClick={() =>
            change([
              ...rows,
              {
                id: (rows.at(-1)?.id ?? -1) + 1,
                name: '',
                source: 'text',
                text: '',
              },
            ])
          }
        >
          添加参数
        </Button>
      </div>
      <Note>
        {hint ? (
          <>
            <strong>{hint.title} 参数说明</strong>
            <dl className="tw:mt-xs tw:grid tw:grid-cols-[auto_1fr] tw:gap-x-md">
              {hint.notes.map(([name, meaning]) => (
                <div key={name} className="tw:contents">
                  <dt>{name}</dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          '参数名按接口文档填写。手机号、验证码和有效期（分钟）在发送时自动填入。'
        )}
      </Note>
      <div className="tw:grid tw:min-w-0 tw:gap-sm">
        <div className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_2.5rem] tw:gap-xs tw:text-label tw:text-secondary">
          <span>参数名</span>
          <span>取值</span>
        </div>
        {rows.map((row, i) => (
          <div key={row.id} className="tw:grid tw:min-w-0 tw:gap-sm">
            <div className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_2.5rem] tw:items-start tw:gap-xs">
              <TextInput
                name={'param-' + i}
                aria-label={'参数名 ' + (i + 1)}
                placeholder="参数名"
                required
                autoCapitalize="none"
                spellCheck={false}
                value={row.name}
                onChange={(e) => patch(row.id, { name: e.target.value })}
              />
              <Choice
                label={'参数取值 ' + (i + 1)}
                options={parameterSources}
                value={row.source}
                onChange={(source) => patch(row.id, { source })}
              />
              <Button
                appearance="plain"
                className="tw:min-h-hit tw:text-secondary"
                icon="Trash"
                label={'删除参数 ' + (i + 1)}
                onClick={() =>
                  change(rows.filter((item) => item.id !== row.id))
                }
              />
            </div>
            {row.source === 'text' && (
              <TextInput
                multiline
                rows={row.text.length > 20 ? 3 : 1}
                required={!!hint?.notes.some(([key]) => key === row.name)}
                aria-label={'自定义内容 ' + (i + 1)}
                placeholder={
                  hint?.notes.find(([key]) => key === row.name)?.[1] ??
                  '固定值或包含变量的文本'
                }
                value={row.text}
                onChange={(e) => patch(row.id, { text: e.target.value })}
              />
            )}
          </div>
        ))}
        {error && (
          <small role="alert" className="tw:text-error-fg">
            {error}
          </small>
        )}
        {rows.some((row) => row.source === 'text') && (
          <small>
            {
              '自定义内容可插入 {phone}、{code}、{minutes} 或 {secret}。密钥请填在上方凭证框。'
            }
          </small>
        )}
      </div>
    </Card>
  );
}
