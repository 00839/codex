import assert from 'node:assert/strict';
import { matchingPage, searchResults, targetFor } from './employee-browser.mjs';

const search = targetFor({ kind: 'EMPLOYEE_DOUYIN_SEARCH', payload: { keyword: '美妆' } });
assert.equal(search.origin, 'https://www.douyin.com');
assert.equal(decodeURIComponent(search.pathname), '/search/美妆');
assert.equal(matchingPage(search.href + '?type=user', search), true);
assert.equal(matchingPage('https://www.douyin.com.evil.example/search/美妆', search), false);
assert.equal(matchingPage('https://www.douyin.com/search/其他人', search), false);
assert.throws(() => targetFor({ kind: 'EMPLOYEE_WECHAT_CONTACT', payload: {} }));
assert.throws(() => targetFor({ kind: 'EMPLOYEE_DOUYIN_PROFILE', payload: { profileId: '../' } }));
assert.deepEqual(searchResults([
  'https://www.douyin.com/user/first?tracking=test', '/user/first', '/user/second',
  'https://other.example/user/third', '/user/Fourth/', '/user/bad%20id',
]), ['first', 'second', 'Fourth']);
assert.equal(searchResults(Array.from({ length: 30 }, (_, index) => '/user/mock-' + index)).length, 20);
console.log('Employee browser destination and candidate validation passed');
