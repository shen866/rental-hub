import { areaList } from '@vant/area-data';

const { province_list, city_list, county_list } = areaList;
const options = (list: Record<string, string>) =>
  Object.entries(list).map(([value, label]) => ({ value, label }));
export const provinces = options(province_list);
const cities = options(city_list).filter((c) => c.label !== '县');
const counties = options(county_list);
export const citiesOf = (province: string) =>
  province
    ? cities.filter((c) => c.value.startsWith(province.slice(0, 2)))
    : [];
// 重庆的区和县在数据源中分属两个市级编码，选择时合并为重庆市。
export const countiesOf = (city: string) =>
  city
    ? counties.filter((c) =>
        c.value.startsWith(city === '500100' ? '50' : city.slice(0, 4)),
      )
    : [];

type Region = { province: string; city: string; county: string };
function cityName(city: string) {
  const name = city_list[city] ?? '';
  return name.includes('直辖县') ? '' : name;
}
export function regionText({ province, city, county }: Region) {
  const first = province_list[province] ?? '';
  const second = cityName(city);
  return first + (first === second ? '' : second) + (county_list[county] ?? '');
}
