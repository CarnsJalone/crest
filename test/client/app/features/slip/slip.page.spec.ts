import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SlipPage } from '../../../../../src/client/src/app/features/slip/slip.page';
import { SlipStore } from '../../../../../src/client/src/app/features/slip/slip.store';
import { settle } from '../../../testing';

async function setup(waveSwell: string | null) {
  const submit = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SlipStore,
        useValue: {
          back: ['/'],
          error: signal(null),
          busy: signal(false),
          swells: { value: signal({ swells: [{ id: 'bored', name: 'Bored' }] }) },
          current: { value: signal(waveSwell ? { swell_id: waveSwell } : null) },
          submit,
        },
      },
    ],
  });
  const f = TestBed.createComponent(SlipPage);
  await settle();
  await f.whenStable();
  return { f, el: f.nativeElement as HTMLElement, submit };
}

describe('slip page note', () => {
  it('asks for one small change, with no picker of its own', async () => {
    const { el, submit, f } = await setup(null);
    expect(el.textContent).toContain('One small change is plenty.');
    expect(el.textContent).toContain('Without a swell, it is kept on your notes page only.');
    expect(el.querySelector('select')).toBeNull();
    const area = el.querySelector('textarea')!;
    area.value = 'go outside';
    area.dispatchEvent(new Event('input'));
    await f.whenStable();
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(submit).toHaveBeenCalledWith(null, 'go outside');
  });

  it('knows the note comes back once the wave has a swell', async () => {
    const { el } = await setup('bored');
    expect(el.textContent).toContain('It comes back with this swell.');
  });
});
