import { Button, Card, Toast } from 'antd-mobile';
import type { CredentialDto } from '@rental-hub/api-client';
import dayjs from 'dayjs';

/** 只在本次签发后展示凭证。 */
export default function CredentialNotice({
  value,
  close,
}: {
  value: CredentialDto;
  close: () => void;
}) {
  return (
    <Card className="card-frame" title="一次性凭证">
      <p>
        请私下交给本人，关闭后无法再次查看。有效期至{' '}
        {dayjs(value.expiresAt).format('YYYY-MM-DD HH:mm')}。
      </p>
      <p className="my-3 break-all select-all">{value.token}</p>
      <div className="flex items-center justify-end gap-3">
        <Button
          size="small"
          color="primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value.token);
              Toast.show('已复制');
            } catch {
              Toast.show('请手动复制凭证');
            }
          }}
        >
          复制凭证
        </Button>
        <Button size="small" onClick={close}>
          关闭
        </Button>
      </div>
    </Card>
  );
}
