import test from 'node:test';
import assert from 'node:assert/strict';
import { backAction } from '../src/lib/backNav.ts';

test('Tổng quan luôn thoát app (dù có lịch sử phía sau)', () => {
  assert.equal(backAction('/', 0), 'exit');
  assert.equal(backAction('/', 3), 'exit');
});

test('Trang con có trang trước thì lùi lại như mũi tên ← của app', () => {
  assert.equal(backAction('/admin', 1), 'back');
  assert.equal(backAction('/device/VH.BB.124.126', 4), 'back');
  assert.equal(backAction('/connect', 1), 'back');
});

test('Màn hình gốc chưa vào app, không có trang trước thì thoát app', () => {
  assert.equal(backAction('/login', 0), 'exit');
  assert.equal(backAction('/connect', 0), 'exit');
});

test('Trang khác không có trang trước thì về Tổng quan, không thoát app', () => {
  assert.equal(backAction('/admin', 0), 'home');
  assert.equal(backAction('/card', 0), 'home');
  assert.equal(backAction('/inspect/abc', 0), 'home');
});
