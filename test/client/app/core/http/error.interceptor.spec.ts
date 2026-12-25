import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../../../../src/client/src/app/core/http/api-error';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';

describe('errorInterceptor', () => {
  let http: HttpClient;
  let ctl: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    ctl = TestBed.inject(HttpTestingController);
  });

  function failure(status: number, body: object | string): Promise<ApiError> {
    const result = new Promise<ApiError>((resolve) =>
      http.get('/x').subscribe({ error: (e: ApiError) => resolve(e) }),
    );
    ctl.expectOne('/x').flush(body, { status, statusText: 'x' });
    return result;
  }

  it('maps the API code and never exposes the raw detail', async () => {
    const e = await failure(409, { detail: 'secret internal text', code: 'session_closed' });
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe('session_closed');
    expect(e.is('session_closed', 'conflict')).toBe(true);
    expect(e.message).not.toContain('secret');
  });

  it('keeps the contact limit code, which its page words itself', async () => {
    expect((await failure(409, { code: 'contact_limit' })).code).toBe('contact_limit');
  });

  it('falls back to a generic code for unknown or missing codes', async () => {
    expect((await failure(500, { detail: 'boom', code: 'weird' })).code).toBe('error');
    expect((await failure(502, '<html>bad gateway</html>')).code).toBe('error');
  });

  it('reports a dropped connection as a network error', async () => {
    const result = new Promise<ApiError>((resolve) =>
      http.get('/x').subscribe({ error: (e: ApiError) => resolve(e) }),
    );
    ctl.expectOne('/x').error(new ProgressEvent('error'));
    const e = await result;
    expect(e.code).toBe('network');
    expect(e.message).toContain('connection');
  });
});
