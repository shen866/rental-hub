import type { Apartment } from '@rental-hub/api-client';
import { useState } from 'react';
import { Choice, FormItem, Grid, TextInput } from '@rental-hub/ui';
import { citiesOf, countiesOf, provinces, regionText } from './addressRegions';

type StoredAddress = Pick<
  Apartment,
  'provinceCode' | 'cityCode' | 'countyCode' | 'addressDetail' | 'address'
>;
export function ApartmentAddress({ apartment }: { apartment?: StoredAddress }) {
  const [initial] = useState(() => ({
    province: apartment?.provinceCode ?? '',
    city: apartment?.cityCode ?? '',
    county: apartment?.countyCode ?? '',
    detail: apartment?.addressDetail ?? apartment?.address ?? '',
  }));
  const [fields, setFields] = useState(initial);
  const { province, city, county, detail } = fields;
  const prefix = regionText(fields);
  const changed =
    province !== initial.province ||
    city !== initial.city ||
    county !== initial.county ||
    detail !== initial.detail;
  const required = !apartment || changed;
  const remaining = 200 - prefix.length;
  return (
    <>
      <Grid columns={2} gap="sm">
        <FormItem label="省 / 直辖市">
          <Choice
            label="省"
            name="province"
            required={required}
            options={provinces}
            value={province}
            onChange={(value) => {
              if (value === province) return;
              const cities = citiesOf(value);
              setFields({
                ...fields,
                province: value,
                city: cities.length === 1 ? cities[0].value : '',
                county: '',
              });
            }}
          />
        </FormItem>
        <FormItem label="市">
          <Choice
            label="市"
            name="city"
            required={required}
            disabled={!province}
            options={citiesOf(province)}
            value={city}
            onChange={(value) => {
              if (value !== city)
                setFields({ ...fields, city: value, county: '' });
            }}
          />
        </FormItem>
      </Grid>
      <FormItem label="区 / 县">
        <Choice
          label="区县"
          name="county"
          required={required}
          disabled={!city}
          options={countiesOf(city)}
          value={county}
          onChange={(value) => setFields({ ...fields, county: value })}
        />
      </FormItem>
      <TextInput
        label="详细地址"
        name="addressDetail"
        placeholder="街道、门牌号、楼栋等"
        required
        pattern={`(?=.*\\S).{1,${remaining}}`}
        maxLength={remaining}
        value={detail}
        onChange={(e) => setFields({ ...fields, detail: e.target.value })}
        error={
          detail.length > remaining ? '完整地址不能超过 200 字' : undefined
        }
      />
      <input
        type="hidden"
        name="address"
        disabled={!required}
        value={prefix + detail.trim()}
      />
    </>
  );
}
