import { expect, type Page } from '@playwright/test';

/** WCAG 2.5.5's floor; our controls aim for 48. */
export const MIN_TAP = 44;

// Interactive elements on screen that are smaller than the floor. Inline text links inside
// a sentence (underlined) are exempt, as WCAG allows. A `compact` button is 40px high to a mouse
// (it grows to 48 for a finger, so touch projects hold it to the floor like the rest).
const TAP_CHECK = (min: number): string[] =>
  [...document.querySelectorAll<HTMLElement>('a, button, label.tap, summary')]
    .filter((e) => e.offsetParent !== null && !e.closest('dialog:not([open])'))
    .filter((e) => !e.classList.contains('underline') && !e.classList.contains('sr-only'))
    .map((e) => {
      // a `data-stretched` link is pressed anywhere on its row, so measure the row
      const hit = e.hasAttribute('data-stretched') ? e.offsetParent! : e;
      return [e, hit.getBoundingClientRect()] as const;
    })
    .filter(([e, r]) => {
      const mouse = !matchMedia('(pointer: coarse)').matches;
      const floor = mouse && e.hasAttribute('data-compact') ? 40 : min;
      return r.width > 0 && (r.height < floor || r.width < min);
    })
    .map(
      ([e, r]) =>
        `${e.tagName} "${(e.textContent ?? '').trim().slice(0, 30)}" ` +
        `${r.width.toFixed(0)}x${r.height.toFixed(0)}`,
    );

// Router view transitions are animations too: wait for them, so checks see the new page and not
// a crossfade. Under reduced motion there are none and this resolves at once.
const SETTLE = (): Promise<unknown> =>
  Promise.all(
    document
      .getAnimations()
      .filter((a) =>
        ((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').startsWith('::view-transition'),
      )
      .map((a) => a.finished.catch(() => null)),
  );

/** No horizontal scroll and no tap target under the floor, on whatever is on screen now. */
export async function expectFits(page: Page, step: string): Promise<void> {
  await page.evaluate(SETTLE);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${step}: horizontal scroll`).toBeLessThanOrEqual(0);
  const small = await page.evaluate(TAP_CHECK, MIN_TAP);
  expect(small, `${step}: tap targets under ${MIN_TAP}px`).toEqual([]);
}

/** The page has no vertical scroll: everything fits one screen. */
export async function expectNoScroll(page: Page, what: string): Promise<void> {
  const over = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(over, `${what} scrolls by ${over}px`).toBeLessThanOrEqual(0);
}
