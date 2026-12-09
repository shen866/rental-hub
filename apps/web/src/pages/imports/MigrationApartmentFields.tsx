import { migrationSheets } from '@rental-hub/api-client';
import styles from './MigrationApartmentFields.module.css';

const apartmentSheet = migrationSheets.find(
  (sheet) => sheet.key === 'apartments',
);
const apartmentFields = new Map(
  apartmentSheet.fields.map((field) => [field.field, field]),
);
const apartmentGroups = apartmentSheet.sections ?? [
  {
    title: '公寓信息',
    fields: apartmentSheet.fields.map(({ field }) => field),
  },
];

function apartmentValue(field: string, value: unknown) {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string' || !value.trim()) return '—';
  return apartmentFields.get(field)?.aliases?.[value] ?? value;
}

/** 按登记表分组展示公寓的全部解析字段，保留空值与零金额的区别。 */
export default function MigrationApartmentFields({
  values,
}: {
  values: Record<string, unknown>;
}) {
  return (
    <div className={styles.apartment}>
      {apartmentGroups.map((group) => (
        <section key={group.title}>
          <h4>{group.title}</h4>
          <dl>
            {group.fields.map((field) => (
              <div key={field}>
                <dt>{apartmentFields.get(field)?.label}：</dt>
                <dd>{apartmentValue(field, values[field])}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {values.apartmentCode || values.nextBillingDate ? (
        <dl>
          {typeof values.apartmentCode === 'string' && (
            <div>
              <dt>公寓编号：</dt>
              <dd>{values.apartmentCode}</dd>
            </div>
          )}
          {typeof values.nextBillingDate === 'string' && (
            <div>
              <dt>下次出账日：</dt>
              <dd>{values.nextBillingDate}</dd>
            </div>
          )}
        </dl>
      ) : null}
    </div>
  );
}
