import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceIdOf, workspaceKeyFor } from '../src/lib/utils.ts';

const URL_A = 'https://script.google.com/macros/s/AAA/exec';
const URL_B = 'https://script.google.com/macros/s/BBB/exec';

test('kết nối lần đầu: khóa = sha1(api_url|tenant_id)', () => {
  assert.equal(workspaceKeyFor([], URL_A, 'T-OLD'), workspaceIdOf(URL_A, 'T-OLD'));
});

test('đổi mã công trình trên máy chủ, kết nối lại bằng mã mới: giữ khóa cũ, không tạo mục trùng', () => {
  const saved = [{ workspace_id: workspaceIdOf(URL_A, 'T-OLD'), api_url: URL_A, tenant_id: 'T-OLD' }];
  assert.equal(workspaceKeyFor(saved, URL_A, 'T-NEW'), saved[0].workspace_id);
});

test('máy chủ khác vẫn tạo công trình riêng', () => {
  const saved = [{ workspace_id: workspaceIdOf(URL_A, 'T-OLD'), api_url: URL_A, tenant_id: 'T-OLD' }];
  assert.equal(workspaceKeyFor(saved, URL_B, 'T-OLD'), workspaceIdOf(URL_B, 'T-OLD'));
  assert.notEqual(workspaceKeyFor(saved, URL_B, 'T-OLD'), saved[0].workspace_id);
});

test('khớp đúng theo mã công trình trước, kể cả khi danh sách có mục cùng máy chủ mã cũ', () => {
  const saved = [
    { workspace_id: 'x', api_url: URL_A, tenant_id: 'T-OLD' },
    { workspace_id: workspaceIdOf(URL_A, 'T-NEW'), api_url: URL_A, tenant_id: 'T-NEW' },
  ];
  assert.equal(workspaceKeyFor(saved, URL_A, 'T-NEW'), workspaceIdOf(URL_A, 'T-NEW'));
});
