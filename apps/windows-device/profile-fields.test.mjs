import assert from 'node:assert/strict';
import { extractProfile } from './profile-fields.mjs';

assert.deepEqual(extractProfile({title:'样例达人 - 抖音', text:'抖音号：123\n粉丝12.3万获赞56万\n地区：浙江 杭州'}), {
  nickname:'样例达人', region:'浙江 杭州', followers:'12.3万',
});
assert.deepEqual(extractProfile({title:'样例达人_抖音', text:'粉丝\n0\nIP属地：上海'}), {
  nickname:'样例达人', region:null, followers:'0',
});
assert.deepEqual(extractProfile({title:'抖音', heading:'样例达人', text:'抖音号：123'}), {
  nickname:'样例达人', region:null, followers:null,
});
assert.equal(extractProfile({title:'访问验证 - 抖音', heading:'访问验证', text:'请完成验证'}), null);
console.log('Douyin profile field fixtures passed');
