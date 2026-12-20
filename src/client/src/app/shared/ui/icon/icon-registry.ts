import { signal } from '@angular/core';

const extra = signal<Readonly<Record<string, string>>>({});

/** Icons added after startup by a lazy feature (see `registerIcons`). */
export const extraIcons = extra.asReadonly();

/** A lazy feature adds the icons only it needs, instead of shipping them in the first load. */
export function registerIcons(icons: Readonly<Record<string, string>>): void {
  extra.update((current) => ({ ...current, ...icons }));
}
