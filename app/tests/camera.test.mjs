import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraSide, isExtraLens, orderCameras, pickQrCamera, nextCamera } from '../src/lib/camera.ts';

// Nhãn Chrome Android kiểu "camera2 N, facing back|front" (Galaxy S10: 0 = sau chính, 1 = trước, 2 = siêu rộng, 3 = tele)
const S10 = [
  { deviceId: 'front', label: 'camera2 1, facing front' },
  { deviceId: 'ultra', label: 'camera2 2, facing back' },
  { deviceId: 'tele', label: 'camera2 3, facing back' },
  { deviceId: 'main', label: 'camera2 0, facing back' },
];

test('Samsung (nhãn camera2): chọn camera sau có số nhỏ nhất, không chọn camera trước', () => {
  assert.equal(pickQrCamera(S10), 'main');
});

test('Nhãn tiếng Việt: bỏ camera siêu rộng và camera trước, chọn "Camera sau"', () => {
  const list = [
    { deviceId: 'f', label: 'Camera trước' },
    { deviceId: 'uw', label: 'Camera siêu rộng' },
    { deviceId: 'm', label: 'Camera sau' },
  ];
  assert.equal(pickQrCamera(list), 'm');
  assert.equal(isExtraLens('Camera siêu rộng'), true);
  assert.equal(isExtraLens('Camera sau'), false);
});

test('iPhone: nhãn tiếng Anh — chọn Back Camera, không chọn Ultra Wide', () => {
  const list = [
    { deviceId: 'uw', label: 'Back Ultra Wide Camera' },
    { deviceId: 'tele', label: 'Back Telephoto Camera' },
    { deviceId: 'main', label: 'Back Camera' },
    { deviceId: 'f', label: 'Front Camera' },
  ];
  assert.equal(pickQrCamera(list), 'main');
});

test('Webcam máy tính / nhãn trống: vẫn chọn được camera duy nhất', () => {
  assert.equal(pickQrCamera([{ deviceId: 'cam', label: 'Integrated Webcam' }]), 'cam');
  assert.equal(pickQrCamera([{ deviceId: 'x', label: '' }]), 'x');
  assert.equal(pickQrCamera([]), '');
});

test('cameraSide nhận đúng trước/sau theo nhiều kiểu nhãn', () => {
  assert.equal(cameraSide('camera2 0, facing back'), 'rear');
  assert.equal(cameraSide('camera2 1, facing front'), 'front');
  assert.equal(cameraSide('Camera sau'), 'rear');
  assert.equal(cameraSide('Camera trước'), 'front');
  assert.equal(cameraSide('FaceTime HD Camera'), 'front');
  assert.equal(cameraSide('Integrated Webcam'), 'unknown');
});

test('nextCamera xoay vòng: sau chính → sau phụ → trước → quay lại, null khi chỉ có 1 camera', () => {
  assert.deepEqual(orderCameras(S10).map((c) => c.deviceId), ['main', 'ultra', 'tele', 'front']);
  assert.equal(nextCamera(S10, 'main').deviceId, 'ultra');
  assert.equal(nextCamera(S10, 'front').deviceId, 'main');
  assert.equal(nextCamera(S10, 'unknown-id').deviceId, 'main');
  assert.equal(nextCamera([{ deviceId: 'a', label: 'Camera sau' }], 'a'), null);
});
