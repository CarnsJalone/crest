import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiClient } from '../../../../../src/client/src/app/core/api/api-client';

describe('ApiClient', () => {
  let api: ApiClient;
  let ctl: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiClient);
    ctl = TestBed.inject(HttpTestingController);
  });
  afterEach(() => ctl.verify());

  it('sends the history query as params and omits undefined ones', () => {
    api.history({ from: '2026-01-01', to: undefined }).subscribe();
    const req = ctl.expectOne((r) => r.url === '/api/v1/sessions');
    expect(req.request.params.get('from')).toBe('2026-01-01');
    expect(req.request.params.has('to')).toBe(false);
    req.flush({ items: [], next_cursor: null });
  });

  it('logs a slip on the open session, or on a new one when there is none', () => {
    api.slip({}, 'abc').subscribe();
    ctl.expectOne('/api/v1/sessions/abc/slip').flush({});
    api.slip({ swell_id: 'bored' }).subscribe();
    const req = ctl.expectOne('/api/v1/slips');
    expect(req.request.body).toEqual({ swell_id: 'bored' });
    req.flush({});
  });

  it('passes the history cursor through', () => {
    api.history({ kind: 'craving', cursor: 'c1', limit: 20 }).subscribe();
    const req = ctl.expectOne((r) => r.url === '/api/v1/sessions');
    expect(req.request.params.toString()).toContain('cursor=c1');
    req.flush({ items: [], next_cursor: null });
  });
});
