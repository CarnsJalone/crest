import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { settle } from '../../../testing';
import { ShapeStore } from '../../../../../src/client/src/app/features/shape/shape.store';

const item = (kind: string, id: string, origin: 'file' | 'app', data = {}) => ({
  kind,
  id,
  origin,
  position: 0,
  data: { id, name: id, ...data },
});

const OVERVIEW = {
  mode: 'files',
  writable: true,
  config_dir: '/x',
  using_examples: false,
  issues: [],
  items: {
    crest: item('crest', 'crest', 'file'),
    swells: [item('swell', 's1', 'file')],
    breaks: [item('break', 'b1', 'file'), item('break', 'b2', 'app'), item('break', 'b3', 'app')],
    principles: [],
  },
};

async function setup() {
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      ShapeStore,
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const store = TestBed.inject(ShapeStore);
  await settle();
  http.expectOne('/api/v1/shape').flush(OVERVIEW);
  await settle();
  return { store, http };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('ShapeStore', () => {
  it('lists items with where they came from, and options for pickers', async () => {
    const { store } = await setup();
    expect(store.items('break').map((i) => i.origin)).toEqual(['file', 'app', 'app']);
    expect(store.options('break')[0]).toEqual({ id: 'b1', name: 'b1' });
    expect(store.item('crest', 'crest')?.origin).toBe('file');
    expect(store.mode()).toBe('files');
  });

  it('asks to confirm the first save of a visit, once', async () => {
    const { store } = await setup();
    expect(store.needsConfirm()).toBe(true);
    store.confirm();
    expect(store.needsConfirm()).toBe(false);
  });

  it('keeps the problems from a refused save for the form', async () => {
    const { store, http } = await setup();
    const saving = store.save('break', null, { id: 'bad' });
    await tick();
    http.expectOne('/api/v1/shape/break').flush(
      {
        detail: 'x',
        code: 'invalid',
        issues: [
          { item: 'break:bad', field: '/name', message: 'Field required', severity: 'error' },
        ],
      },
      { status: 422, statusText: 'Unprocessable' },
    );
    expect(await saving).toBe(false);
    expect(store.issues()[0]?.field).toBe('/name');
    expect(store.error()?.is('invalid')).toBe(true);
  });

  it('reloads after a save and reports what still uses something', async () => {
    const { store, http } = await setup();
    const removing = store.remove('break', 'b2');
    await tick();
    http
      .expectOne('/api/v1/shape/break/b2')
      .flush(
        { detail: 'x', code: 'in_use', referrers: ['swell:s1'] },
        { status: 409, statusText: 'Conflict' },
      );
    expect(await removing).toBe(false);
    expect(store.referrers()).toEqual(['swell:s1']);

    const again = store.remove('break', 'b3');
    await tick();
    http.expectOne('/api/v1/shape/break/b3').flush(null, { status: 204, statusText: 'No Content' });
    expect(await again).toBe(true);
    await settle();
    http.expectOne('/api/v1/shape').flush(OVERVIEW); // it re-reads the config
  });

  it('moves one of your own items among your own only', async () => {
    const { store, http } = await setup();
    const moving = store.move('break', 'b3', -1);
    await tick();
    const req = http.expectOne('/api/v1/shape/break/order');
    expect(req.request.body).toEqual({ ids: ['b3', 'b2'] });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await moving;
    await settle();
    http.expectOne('/api/v1/shape').flush(OVERVIEW);
    await store.move('break', 'b2', -1); // already first among yours: no request
    http.expectNone('/api/v1/shape/break/order');
  });

  it('joins and unjoins two items through the links endpoint, then re-reads the config', async () => {
    const { store, http } = await setup();
    const joining = store.link('swell:s1', 'break:b2');
    await tick();
    const post = http.expectOne('/api/v1/shape/links');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ from: 'swell:s1', to: 'break:b2' });
    post.flush(item('swell', 's1', 'file'), { status: 201, statusText: 'Created' });
    expect(await joining).toBe(true);
    await settle();
    http.expectOne('/api/v1/shape').flush(OVERVIEW);

    const leaving = store.unlink('swell:s1', 'break:b2');
    await tick();
    const del = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/v1/shape/links');
    expect(del.request.params.get('from')).toBe('swell:s1');
    expect(del.request.params.get('to')).toBe('break:b2');
    del.flush({ detail: 'x', code: 'read_only' }, { status: 409, statusText: 'Conflict' });
    expect(await leaving).toBe(false);
    expect(store.error()?.is('read_only')).toBe(true);
  });
});
