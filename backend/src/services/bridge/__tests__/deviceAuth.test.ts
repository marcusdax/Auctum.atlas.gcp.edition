import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

const SECRET = 'auctum-device-dev-only-secret-not-for-production';

test('device JWT round-trips with correct payload fields', () => {
  const payload = { deviceId: 'dev_123', companyId: 'comp_456', userId: 'usr_789' };
  const token = jwt.sign(payload, SECRET, { expiresIn: '30d' });

  const decoded = jwt.verify(token, SECRET) as Record<string, unknown>;
  assert.equal(decoded.deviceId, 'dev_123');
  assert.equal(decoded.companyId, 'comp_456');
  assert.equal(decoded.userId, 'usr_789');
  assert.ok(typeof decoded.iat === 'number');
  assert.ok(typeof decoded.exp === 'number');
});

test('device JWT expiry is 30 days', () => {
  const token = jwt.sign(
    { deviceId: 'dev_1', companyId: 'comp_1', userId: 'usr_1' },
    SECRET,
    { expiresIn: '30d' },
  );
  const decoded = jwt.verify(token, SECRET) as { iat: number; exp: number };
  assert.equal(decoded.exp - decoded.iat, 30 * 24 * 60 * 60);
});

test('device JWT rejects with wrong secret', () => {
  const token = jwt.sign(
    { deviceId: 'dev_1', companyId: 'comp_1', userId: 'usr_1' },
    SECRET,
    { expiresIn: '30d' },
  );
  assert.throws(
    () => jwt.verify(token, 'wrong-secret'),
    { name: 'JsonWebTokenError' },
  );
});

test('expired device JWT throws TokenExpiredError', () => {
  const token = jwt.sign(
    { deviceId: 'dev_1', companyId: 'comp_1', userId: 'usr_1' },
    SECRET,
    { expiresIn: '-1s' },
  );
  assert.throws(
    () => jwt.verify(token, SECRET),
    { name: 'TokenExpiredError' },
  );
});

test('Bearer header extraction pattern works', () => {
  const token = jwt.sign({ deviceId: 'dev_1' }, SECRET, { expiresIn: '1h' });
  const header = `Bearer ${token}`;

  assert.ok(header.startsWith('Bearer '));
  const extracted = header.substring(7);
  assert.equal(extracted, token);

  const decoded = jwt.verify(extracted, SECRET) as Record<string, unknown>;
  assert.equal(decoded.deviceId, 'dev_1');
});
