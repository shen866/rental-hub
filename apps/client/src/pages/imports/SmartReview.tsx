import {
  migrationImportsControllerReviewSmart,
  migrationSheets,
  type BatchReviewDto,
  type SmartActionDto,
  type SmartReviewDto,
} from '@rental-hub/api-client';
import { Notice, OperatingAction } from '../../components/business';
import { Card, Choice, Disclosure, FieldStack } from '../../components/ui';
import { read } from '../../lib/operations';

/** 逐步核对原表、候选字段与关联，每次提交都使用服务端最新快照。 */
export default function SmartReview({
  id,
  batch,
  smart,
}: {
  id: string;
  batch: BatchReviewDto;
  smart: SmartReviewDto;
}) {
  const digest = batch.workbookReview?.digest;
  if (!digest) return <Notice message="缺少源表版本，请刷新批次" />;
  const review = (
    request: RequestInit,
    input: Omit<SmartActionDto, 'digest' | 'updatedAt'>,
  ) =>
    migrationImportsControllerReviewSmart(
      batch.id,
      { ...input, digest, updatedAt: batch.updatedAt },
      request,
    );
  return (
    <FieldStack>
      <h3>查看原表与复核</h3>
      {smart.assistance && <small>{smart.assistance}</small>}
      {smart.sheets.map((sheet) => {
        const cells = new Map(sheet.cells.map((c) => [c.ref, c.display]));
        return (
          <Card stack key={sheet.name}>
            <h3>{sheet.name}</h3>
            <Disclosure summary="原始单元格">
              {sheet.cells.map((c) => (
                <p key={c.ref}>
                  {c.ref} · {c.display}
                </p>
              ))}
            </Disclosure>
            {sheet.regions.map((region) => {
              const source = { sheet: sheet.name, range: region.range };
              const target = migrationSheets.find(
                (s) => s.key === region.target,
              );
              return (
                <FieldStack key={region.range}>
                  <strong>
                    {region.range} · {target?.title ?? '未识别'}
                    {region.excluded ? ' · 已忽略' : ''}
                  </strong>
                  {region.issue && <Notice message={region.issue} />}
                  {region.reasons.map((reason, i) => (
                    <small key={i}>{reason}</small>
                  ))}
                  {region.needsApproval && !region.excluded && (
                    <OperatingAction
                      inline
                      invalidate="apartment"
                      id={id}
                      title="确认当前解析方案"
                      run={(_, r) =>
                        review(r, { ...source, action: 'acceptPlan' })
                      }
                    />
                  )}
                  {!region.excluded &&
                    region.records
                      .filter((rec) => !rec.excluded)
                      .map((rec) => (
                        <Disclosure
                          key={rec.id}
                          open={rec.fields.some(
                            (f) => f.status === 'review_required' || !!f.code,
                          )}
                          summary={'记录 · ' + (rec.rowNumber ?? rec.id)}
                        >
                          {rec.issue && <Notice message={rec.issue} />}
                          {rec.fields.map((f) => {
                            const selected =
                              f.recommendation ?? f.selected ?? f.field;
                            const candidates =
                              target?.fields.filter(
                                (d) =>
                                  d.field === selected ||
                                  f.candidates.includes(d.field),
                              ) ?? [];
                            const needsReview =
                              f.status === 'review_required' || !!f.code;
                            return (
                              <div key={f.ref + '-' + f.label}>
                                <p>
                                  {f.ref} · {f.label} ·{' '}
                                  {f.source ?? f.normalized ?? cells.get(f.ref)}{' '}
                                  {needsReview ? '待确认' : ''}
                                </p>
                                {f.recommendedBy && (
                                  <small>{f.recommendedBy}建议</small>
                                )}
                                {f.message && <small>{f.message}</small>}
                                {needsReview && (
                                  <OperatingAction
                                    inline
                                    invalidate="apartment"
                                    id={id}
                                    title="确认字段"
                                    run={(form, r) =>
                                      review(r, {
                                        ...source,
                                        action: 'field',
                                        record: rec.id,
                                        label: f.labels.at(-1),
                                        ref: f.ref,
                                        field: read(form, 'field'),
                                      })
                                    }
                                  >
                                    <Choice
                                      name="field"
                                      label={
                                        (f.recommendedBy ?? '识别') + '建议'
                                      }
                                      defaultValue={selected}
                                      required
                                      options={candidates.map((d) => ({
                                        label: d.label,
                                        value: d.field,
                                      }))}
                                    />
                                  </OperatingAction>
                                )}
                              </div>
                            );
                          })}
                        </Disclosure>
                      ))}
                </FieldStack>
              );
            })}
          </Card>
        );
      })}
      {smart.links.map((link, i) => (
        <p key={i}>{link}</p>
      ))}
      <OperatingAction
        inline
        invalidate="apartment"
        id={id}
        title={smart.confirmedLinks ? '撤销关联确认' : '确认以上关联'}
        run={(_, r) => review(r, { action: 'links' })}
      />
    </FieldStack>
  );
}
