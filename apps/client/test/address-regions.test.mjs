import assert from 'node:assert/strict';
import test from 'node:test';
import {
  regionText,
  provinces,
  citiesOf,
  countiesOf,
} from '../src/components/business/addressRegions.ts';
test('按选中区划组装地址，直辖市和省直辖县不拼接重复层级', () => {
  for (const [county, expected] of [
    ['441928', '广东省东莞市寮步镇'],
    ['440106', '广东省广州市天河区'],
    ['110105', '北京市朝阳区'],
    ['500237', '重庆市巫山县'],
    ['419001', '河南省济源市'],
  ]) {
    const province = county.slice(0, 2) + '0000';
    const city = citiesOf(province).find((c) =>
      countiesOf(c.value).some((d) => d.value === county),
    )?.value;
    assert.ok(city);
    assert.equal(regionText({ province, city, county }), expected);
  }
});
test('各级可选地区都有下一级选项', () => {
  for (const p of provinces) {
    const cities = citiesOf(p.value);
    assert.ok(cities.length, p.label);
    for (const c of cities) assert.ok(countiesOf(c.value).length, c.label);
  }
});
