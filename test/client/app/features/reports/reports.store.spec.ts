import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ApiClient } from '../../../../../src/client/src/app/core/api/api-client';
import { CLOCK } from '../../../../../src/client/src/app/core/tokens';
import { settle } from '../../../testing';
import { ReportsStore } from '../../../../../src/client/src/app/features/reports/reports.store';

function setup(range?: string) {
  const params = new BehaviorSubject(convertToParamMap(range ? { range } : {}));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: params } },
      { provide: CLOCK, useValue: () => new Date(2026, 2, 10) },
      ReportsStore,
    ],
  });
  const store = TestBed.inject(ReportsStore);
  const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  return { store, params, nav, http: TestBed.inject(HttpTestingController) };
}

describe('ReportsStore', () => {
  it('defaults to 90 days with weekly buckets', () => {
    const { store } = setup();
    expect(store.range()).toBe('90d');
    expect(store.bucket()).toBe('week');
    expect(store.query().to).toBe('2026-03-10');
  });

  it('reads the range from the URL and ignores junk', () => {
    expect(setup('7d').store.query().from).toBe('2026-03-04');
    TestBed.resetTestingModule();
    expect(setup('x').store.range()).toBe('90d');
  });

  it('keeps the range in the query string when it changes', async () => {
    const { store, nav } = setup();
    await store.setRange('30d');
    expect(nav).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { range: '30d' }, queryParamsHandling: 'merge' }),
    );
  });

  it('re-fetches a loaded report when the range changes', async () => {
    const { store, params, http } = setup('7d');
    const api = TestBed.inject(ApiClient);
    const res = TestBed.runInInjectionContext(() => store.load((q) => api.outcomes(q)));
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/stats/outcomes' && r.params.get('from') === '2026-03-04')
      .flush({ rode_it_out: 1, slipped: 0, abandoned: 0, open: 0 });
    await settle();
    expect(res.value()?.rode_it_out).toBe(1);

    params.next(convertToParamMap({ range: '30d' }));
    await settle();
    http
      .expectOne((r) => r.params.get('from') === '2026-02-09')
      .flush({
        rode_it_out: 5,
        slipped: 0,
        abandoned: 0,
        open: 0,
      });
    await settle();
    expect(res.value()?.rode_it_out).toBe(5);
  });
});
