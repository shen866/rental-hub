import type { ReactNode } from 'react';
import { DetailSummary, SummaryActions } from '../../../components/business';
import { Flex, Info } from '../../../components/ui';

/** 共用联系人摘要布局，字段和操作由各详情页提供。 */
export function ProspectSummary({
  name,
  icon,
  tag,
  edit,
  title,
  contactName,
  details,
  rent,
}: {
  name: string;
  icon: 'Visit' | 'Book';
  tag: ReactNode;
  edit?: () => void;
  title: string;
  contactName: string;
  details: string[][];
  rent: string;
}) {
  return (
    <DetailSummary
      actions={
        <SummaryActions
          name={name}
          edit={edit}
          view={
            <div>
              <Info label={icon === 'Visit' ? '租房意向' : '房间'}>
                {title}
              </Info>
              <Info label="联系人">{contactName}</Info>
              {details.map(
                ([k, v]) =>
                  v && (
                    <Info key={k} label={k}>
                      {v}
                    </Info>
                  ),
              )}
              <Info label={icon === 'Visit' ? '月租预算' : '挂牌月租'}>
                {rent}
              </Info>
            </div>
          }
        />
      }
      kind="prospect"
      title={contactName}
      description={title}
      icon={icon}
      tag={tag}
    >
      {details.map(
        ([k, v]) =>
          v && (
            <Flex
              align="center"
              justify="space-between"
              data-summary-row=""
              key={k}
            >
              {k}
              <b>{v}</b>
            </Flex>
          ),
      )}
      <Flex
        align="center"
        justify="space-between"
        className="tw:pt-md tw:border-t tw:border-inverse/22"
      >
        <span>{icon === 'Visit' ? '月租预算' : '挂牌月租'}</span>
        <b className="tw:text-section-title">{rent}</b>
      </Flex>
    </DetailSummary>
  );
}
