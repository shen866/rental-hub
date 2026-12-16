import { confirmDeletion } from '../../lib/confirm-deletion';
import { CalendarOutline, RightOutline } from 'antd-mobile-icons';
import { Tag, Dialog, Button, Card } from 'antd-mobile';
import { useState } from 'react';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import type { Booking } from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import DescriptionList from '../../components/DescriptionList/DescriptionList';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import { maskPhone, businessToday, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';

/** 预订卡片突出联系人、跟进状态和备注，结束预订通过明确标注的操作入口办理。 */
export default function BookingCard({
  booking,
  canManage,
  canSign,
  onClose,
  onDelete,
}: {
  booking: Booking;
  canManage: boolean;
  canSign: boolean;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const navigate = useBusinessNavigate();
  const [showDetails, setShowDetails] = useState(false);
  const expired =
    !!booking.checkInDate && booking.checkInDate < businessToday();
  const open = !booking.closedAt && !expired;
  const paid = booking.depositAmount != null;
  const canClose = canManage && open && !paid;
  const status = booking.paymentId
    ? '已转租约付款'
    : paid
      ? open
        ? '已收定金待签约'
        : '到期未签约 · 定金不退'
      : open
        ? '历史意向'
        : '已结束';

  const stayDetails = [
    { label: '房间', value: booking.roomLabel },
    { label: '入住日期', value: booking.checkInDate },
  ].filter(({ value }) => value);
  const depositDetails = [
    {
      label: '实收定金',
      valueClassName: 'text-income',
      value: paid ? formatMoney(booking.depositAmount) : null,
    },
    {
      label: '收款方式',
      value:
        paid && booking.depositMethod
          ? paymentMethodLabels[booking.depositMethod]
          : null,
    },
  ].filter(({ value }) => value);

  const details = [...stayDetails, ...depositDetails];

  const confirmClose = async () => {
    if (
      await Dialog.confirm({
        content: `结束“${booking.contactName ?? (maskPhone(booking.phone) || '未登记姓名')}”的预订？`,
        confirmText: '结束预订',
      })
    )
      onClose();
  };

  async function handleDelete() {
    if (
      await confirmDeletion(
        `永久删除「${booking.contactName ?? (maskPhone(booking.phone) || '未登记姓名')}」的预订？`,
        booking.paymentId
          ? '预订将永久删除，已转入租约的付款继续归属该租约。'
          : '联系人、预订和该预订的定金登记将一起删除，无法恢复。',
      )
    )
      onDelete?.();
  }

  /** 签约时携带预订联系人，已选房间时同时带入入住日期。 */
  function openSigning() {
    const target = booking.roomId
      ? {
          pathname: `/rooms/${booking.roomId}/lease/new`,
          search: booking.checkInDate
            ? `?availableFrom=${booking.checkInDate}`
            : '',
        }
      : '/rooms';
    void navigate(target, {
      state: {
        bookingContact: {
          id: booking.id,
          depositAmount: booking.depositAmount,
          name: booking.contactName,
          phone: booking.phone,
        },
      },
    });
  }

  return (
    <>
      <ActionCard
        aria-label={`预订 ${booking.contactName ?? (maskPhone(booking.phone) || '未登记姓名')} 的操作`}
        onView={() => setShowDetails(true)}
        actions={[
          ...(open && canSign
            ? [{ key: 'sign', text: '签约', onClick: openSigning }]
            : []),
          ...(canClose
            ? [
                {
                  key: 'close',
                  text: '结束预订',
                  danger: true,
                  onClick: () => void confirmClose(),
                },
              ]
            : []),
        ]}
        className="[--adm-card-padding-inline:var(--space-12)]
      [--adm-card-body-padding-block:var(--space-8)] inline-full card-frame"
      >
        <article>
          <header className="flex items-start gap-2">
            <span className="record-icon">
              <CalendarOutline aria-hidden="true" />
            </span>
            <div className="[overflow-wrap:anywhere] record-identity">
              <h3>
                {booking.contactName ??
                  (maskPhone(booking.phone) || '未登记姓名')}
              </h3>
              <p>
                {booking.contactName
                  ? maskPhone(booking.phone) || '未填写手机号'
                  : '未登记姓名'}
              </p>
            </div>
            <Tag
              className="status-tag"
              color={mobileStatusColor(open ? 'FOLLOWING' : 'CLOSED')}
              fill="outline"
            >
              {status}
            </Tag>
            <RightOutline className="shrink-0 text-muted" aria-hidden="true" />
          </header>
          {details.length > 0 && (
            <DescriptionList
              layout="stacked"
              mobileColumns={2}
              className="mt-2"
              items={details}
            />
          )}
          {booking.note && (
            <p className="text-muted [overflow-wrap:anywhere] [margin:var(--space-4)_0_0] text-ui-meta leading-ui-body">
              {booking.note}
            </p>
          )}
        </article>
      </ActionCard>
      <RecordDetailOverlay
        label="预订详情"
        visible={showDetails}
        onClose={() => setShowDetails(false)}
      >
        <div className="grid min-w-0 gap-3">
          <Card
            className="card-frame"
            title={
              <h2>
                {booking.contactName ??
                  (maskPhone(booking.phone) || '未登记姓名')}
              </h2>
            }
            extra={<Tag fill="outline">{status}</Tag>}
          >
            <DescriptionList
              items={[
                { label: '手机号', value: maskPhone(booking.phone) || '—' },
                ...stayDetails,
                ...(booking.note
                  ? [{ label: '备注', value: booking.note, fullWidth: true }]
                  : []),
              ]}
            />
          </Card>
          {depositDetails.length > 0 && (
            <Card className="card-frame" title={<h2>预订定金</h2>}>
              <DescriptionList items={depositDetails} />
            </Card>
          )}
          {onDelete && (
            <Button
              size="middle"
              fill="solid"
              block
              color="danger"
              onClick={() => void handleDelete()}
            >
              删除预订
            </Button>
          )}
        </div>
      </RecordDetailOverlay>
    </>
  );
}
