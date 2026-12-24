import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me } from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { IntegrationsHubPage } from '../../../../../src/client/src/app/features/integrations/integrations-hub.page';

async function setup(role: 'admin' | 'member') {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  TestBed.inject(AuthStore).set({ role } as Me);
  const f = TestBed.createComponent(IntegrationsHubPage);
  await f.whenStable();
  return Array.from((f.nativeElement as HTMLElement).querySelectorAll('nav a')).map((a) =>
    a.getAttribute('href'),
  );
}

describe('IntegrationsHubPage', () => {
  it('leads an admin to Notifications and Sign-in', async () => {
    expect(await setup('admin')).toEqual([
      '/integrations/notifications',
      '/integrations/authentication',
    ]);
  });

  it('leads a member to Notifications only', async () => {
    expect(await setup('member')).toEqual(['/integrations/notifications']);
  });
});
