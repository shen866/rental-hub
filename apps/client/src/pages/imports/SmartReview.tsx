import {
  migrationImportsControllerReviewSmart,
  migrationSheets,
  type BatchReviewDto,
  type SmartActionDto,
  type SmartReviewDto,
} from '@rental-hub/api-client';
import { Notice, OperatingAction } from '../../components/business';
import {
  Card,
  Choice,
  Disclosure,
  FieldStack,
  TextInput,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';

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
                  {!region.excluded && (
                    <Disclosure summary="调整区域识别">
                      <OperatingAction
                        id={id}
                        inline
                        invalidate="apartment"
                        title="重新解析区域"
                        confirm="将按新设置重新解析该区域，原区域的手工确认将被替换。"
                        run={(form, r) =>
                          review(r, {
                            ...source,
                            action: 'region',
                            nextRange: read(form, 'range'),
                            target: read(form, 'target'),
                            layout: read(
                              form,
                              'layout',
                            ) as SmartActionDto['layout'],
                            header: Number(read(form, 'header')),
                            start: Number(read(form, 'start')),
                          })
                        }
                      >
                        <TextInput
                          name="range"
                          label="单元格范围"
                          required
                          defaultValue={region.range}
                        />
                        <Choice
                          name="target"
                          label="台账用途"
                          required
                          defaultValue={region.target ?? ''}
                          options={migrationSheets.map((s) => ({
                            label: s.title,
                            value: s.key,
                          }))}
                        />
                        <Choice
                          name="layout"
                          label="排列方式"
                          required
                          defaultValue={region.layout}
                          options={[
                            { label: '按行', value: 'row' },
                            { label: '按列', value: 'column' },
                            { label: '登记表', value: 'form' },
                            { label: '交叉表（房号与年月）', value: 'unpivot' },
                            { label: '重复登记卡', value: 'repeat' },
                            { label: '房间租约合表', value: 'combined' },
                          ]}
                        />
                        <TextInput
                          name="header"
                          type="number"
                          min={1}
                          required
                          label="表头行或列"
                          defaultValue={region.header || 1}
                        />
                        <TextInput
                          name="start"
                          type="number"
                          min={1}
                          required
                          label="数据起始行或列"
                          defaultValue={region.start || 2}
                        />
                      </OperatingAction>
                    </Disclosure>
                  )}
                  {region.issue && (
                    <p className="tw:text-error-fg tw:wrap-anywhere">
                      {region.issue}
                    </p>
                  )}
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
                          {rec.periodHint && <p>对应账期 {rec.periodHint}</p>}
                          {rec.issue && (
                            <p className="tw:text-error-fg tw:wrap-anywhere">
                              {rec.issue}
                            </p>
                          )}
                          {rec.fields.map((f) => {
                            const selected =
                              f.recommendation ?? f.selected ?? f.field;
                            const candidates = target?.fields ?? [];
                            const needsReview =
                              f.status === 'review_required' || !!f.code;
                            const ref = f.source || f.ref;
                            const shared =
                              region.layout === 'unpivot' &&
                              f.accepted === 'roomNo';
                            return (
                              <div key={f.ref + '-' + f.label}>
                                <p>
                                  {ref} · {f.label} ·{' '}
                                  {cells.get(ref) ?? f.normalized}
                                  {f.correction && ' → ' + f.correction}{' '}
                                  {needsReview ? '待确认' : ''}
                                </p>
                                {f.recommendedBy && (
                                  <small>{f.recommendedBy}建议</small>
                                )}
                                {f.message && <small>{f.message}</small>}
                                {target && !shared && ref && (
                                  <Disclosure
                                    summary={
                                      needsReview ? '核对字段' : '修正字段'
                                    }
                                    open={needsReview}
                                  >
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
                                          ref,
                                          correction:
                                            read(form, 'correction') ||
                                            undefined,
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
                                      <TextInput
                                        name="correction"
                                        label="更正值（留空沿用源值）"
                                        defaultValue={f.correction}
                                      />
                                    </OperatingAction>
                                  </Disclosure>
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
