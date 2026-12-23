import { describe, expect, it } from 'vitest';
import {
  checks,
  type Facts,
} from '../../../../../src/client/src/app/features/integrations/setup-help.page';

const ready: Facts = {
  serverReady: true,
  serverReason: '',
  secure: true,
  worker: true,
  ios: false,
  standalone: false,
  permission: 'granted',
  subscribed: true,
};

describe('setup checks', () => {
  it('skips the build check on an insecure page, where it cannot be told', () => {
    const labels = checks({ ...ready, secure: false, worker: false }).map((c) => c.label);
    expect(labels.some((l) => l.includes('production build'))).toBe(false);
  });

  it('all pass when everything is in place', () => {
    expect(checks(ready).every((c) => c.ok)).toBe(true);
  });

  it("passes the server's own reason through", () => {
    const [server] = checks({
      ...ready,
      serverReady: false,
      serverReason: 'The server said so',
    });
    expect(server).toMatchObject({ ok: false, fix: 'The server said so' });
  });

  it('asks about the Home Screen only on iPhone and iPad', () => {
    const label = 'Opened from the Home Screen (iPhone and iPad)';
    expect(checks(ready).some((c) => c.label === label)).toBe(false);
    expect(checks({ ...ready, ios: true }).find((c) => c.label === label)?.ok).toBe(false);
  });

  it('explains a block differently from not asked yet', () => {
    const fix = (p: Facts['permission']) =>
      checks({ ...ready, permission: p }).find((c) => c.label.startsWith('You allowed'))?.fix;
    expect(fix('denied')).toContain('blocked');
    expect(fix('default')).toContain('Turn on notifications');
  });
});
