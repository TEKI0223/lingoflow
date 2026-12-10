import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLocalNetworkAddress } from '@/lib/net/local-network';

test('allows loopback, private and link-local addresses', () => {
  for (const ip of [
    '127.0.0.1',
    '::1',
    '[::1]',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.23',
    '::ffff:192.168.1.23',
    '169.254.10.1',
    'fe80::1%en0',
    'fd12:3456::5',
  ]) {
    assert.equal(isLocalNetworkAddress(ip), true, ip);
  }
});

test('refuses public addresses and garbage', () => {
  for (const ip of [
    '8.8.8.8',
    '172.32.0.1',
    '::ffff:8.8.8.8',
    '2001:4860:4860::8888',
    '',
    'localhost',
    'not an ip',
    null,
    undefined,
  ]) {
    assert.equal(isLocalNetworkAddress(ip), false, String(ip));
  }
});
