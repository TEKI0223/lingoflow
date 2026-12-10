import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCliStream, parseRateLimitEvent, reportedWith } from './claude-quota';

const now = new Date('2026-12-10T13:14:13.000Z');

const rateLimitEvent = {
  type: 'rate_limit_event',
  rate_limit_info: {
    status: 'allowed',
    rateLimitType: 'five_hour',
    unifiedWindows: {
      five_hour: { utilization: 0.34, resetsAt: 1796911800, status: 'allowed' },
      seven_day: { utilization: 0.64, resetsAt: 1797008400, status: 'allowed' },
    },
  },
};

describe('parseRateLimitEvent', () => {
  it('reads both windows, reset times as ISO', () => {
    assert.deepEqual(parseRateLimitEvent(rateLimitEvent, now), {
      fiveHour: { utilization: 0.34, resetsAt: '2026-12-10T14:10:00.000Z' },
      sevenDay: { utilization: 0.64, resetsAt: '2026-12-11T17:00:00.000Z' },
      checkedAt: '2026-12-10T13:14:13.000Z',
    });
  });

  it('keeps a window it can read, clamps utilization, and drops a bad reset time', () => {
    const quota = parseRateLimitEvent(
      {
        rate_limit_info: {
          unifiedWindows: { five_hour: { utilization: 1.2, resetsAt: 'soon' }, seven_day: {} },
        },
      },
      now,
    );
    assert.deepEqual(quota?.fiveHour, { utilization: 1, resetsAt: null });
    assert.equal(quota?.sevenDay, null);
  });

  it('returns null when there are no windows', () => {
    assert.equal(parseRateLimitEvent({ rate_limit_info: { status: 'allowed' } }, now), null);
    assert.equal(parseRateLimitEvent(null, now), null);
    assert.equal(
      parseRateLimitEvent({ rate_limit_info: { unifiedWindows: { five_hour: {} } } }, now),
      null,
    );
  });
});

describe('parseCliStream', () => {
  it('takes the result line and the rate-limit event from stream output', () => {
    const stdout = [
      JSON.stringify({ type: 'system', subtype: 'init' }),
      JSON.stringify({ type: 'assistant', message: {} }),
      'not json',
      JSON.stringify(rateLimitEvent),
      JSON.stringify({ type: 'result', subtype: 'success', structured_output: { a: 1 } }),
      '',
    ].join('\n');
    const { result, quota } = parseCliStream(stdout, now);
    assert.deepEqual(result?.structured_output, { a: 1 });
    assert.equal(quota?.fiveHour?.utilization, 0.34);
  });

  it('has no quota when no event came, and reads plain JSON output as the result', () => {
    const plain = JSON.stringify({ type: 'result', result: 'ok' }, null, 2);
    assert.deepEqual(parseCliStream(plain, now), {
      result: { type: 'result', result: 'ok' },
      quota: null,
    });
    assert.deepEqual(parseCliStream('garbage', now), { result: null, quota: null });
  });
});

describe('reportedWith', () => {
  const quota = { fiveHour: null, sevenDay: null, checkedAt: '2026-12-10T13:14:13.000Z' };
  it('is true for something saved right after the call', () => {
    assert.equal(reportedWith(quota, '2026-12-10T13:14:13.400Z'), true);
    assert.equal(reportedWith(quota, '2026-12-10T13:14:12.500Z'), true);
  });
  it('is false for older or much later records, and bad dates', () => {
    assert.equal(reportedWith(quota, '2026-12-10T13:10:00.000Z'), false);
    assert.equal(reportedWith(quota, '2026-12-10T13:20:00.000Z'), false);
    assert.equal(reportedWith(quota, 'nope'), false);
  });
});
