import { areaList } from '@vant/area-data';
import { BadRequestException } from '@nestjs/common';

const { province_list, city_list, county_list } = areaList;
const regions = new Map(
  Object.entries(county_list).map(([countyCode, county]) => {
    const provinceCode = countyCode.slice(0, 2) + '0000';
    // 重庆的县单列在 5002 下，选择器统一归入重庆市。
    const cityCode = countyCode.startsWith('50')
      ? '500100'
      : countyCode.slice(0, 4) + '00';
    const province = province_list[provinceCode];
    const city = city_list[cityCode];
    const prefix =
      province +
      (city === province || city.includes('直辖县') ? '' : city) +
      county;
    return [
      countyCode,
      { provinceCode, cityCode, countyCode, prefix, short: city + county },
    ];
  }),
);

/** 旧地址只匹配唯一的完整市区前缀，无法确定时保留原文。 */
export function legacyAddressParts(address: string) {
  const text = address.trim();
  let match:
    | {
        provinceCode: string;
        cityCode: string;
        countyCode: string;
        addressDetail: string;
      }
    | undefined;
  for (const region of regions.values()) {
    const prefix = text.startsWith(region.prefix)
      ? region.prefix
      : region.short;
    if (!text.startsWith(prefix)) continue;
    const addressDetail = text.slice(prefix.length).trim();
    if (!addressDetail || match) return unparsed(address);
    const { provinceCode, cityCode, countyCode } = region;
    match = { provinceCode, cityCode, countyCode, addressDetail };
  }
  return match ?? unparsed(address);
}
function unparsed(addressDetail: string) {
  return {
    provinceCode: null,
    cityCode: null,
    countyCode: null,
    addressDetail,
  };
}

/** 选择区县后按区划表确定上级，不依赖自由文本猜测。 */
export function addressParts(address: string, countyCode?: string) {
  if (!countyCode) return legacyAddressParts(address);
  const region = regions.get(countyCode);
  if (!region || !address.startsWith(region.prefix))
    throw new BadRequestException('地址与所选区县不符');
  const addressDetail = address.slice(region.prefix.length).trim();
  if (!addressDetail) throw new BadRequestException('请填写详细地址');
  return {
    provinceCode: region.provinceCode,
    cityCode: region.cityCode,
    countyCode,
    addressDetail,
  };
}
