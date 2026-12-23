import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const UI = join(process.cwd(), 'src/app/shared/ui');
const GALLERY = readFileSync(
  join(process.cwd(), 'src/app/features/dev/gallery.component.ts'),
  'utf8',
);

/** Every shared/ui component must be shown in the dev gallery. */
describe('component gallery', () => {
  const selectors = readdirSync(UI, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(UI, d.name)).map((f) => join(UI, d.name, f)))
    .filter((f) => f.endsWith('.component.ts'))
    .map((f) => /selector: '([^']+)'/.exec(readFileSync(f, 'utf8'))?.[1])
    .filter((s): s is string => !!s);

  it('finds the components', () => expect(selectors.length).toBeGreaterThan(10));

  it.each(selectors)('shows %s', (selector) => {
    // `button[crest-button], a[crest-button]` -> either form is enough.
    const used = selector.split(',').some((part) => {
      const attr = /^(\w+)?\[([\w-]+)\]$/.exec(part.trim());
      const pattern = attr ? `<${attr[1] ?? ''}\\s[^>]*\\b${attr[2]}\\b` : `<${part.trim()}[\\s>/]`;
      return new RegExp(pattern).test(GALLERY);
    });
    expect(used).toBe(true);
  });
});
