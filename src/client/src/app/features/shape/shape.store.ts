import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { ShapeApi } from './shape-api';
import type { ShapeIssue, ShapeItem, ShapeKind } from '../../core/api/models';
import { ApiError } from '../../core/http/api-error';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { SHAPE_ICONS } from './shape-icons';
import type { PickOption } from '../../shared/ui/ordered-picker/ordered-picker.component';

const CONFIRMED = 'crest-shape-confirmed';
const LISTS = { swell: 'swells', break: 'breaks', principle: 'principles' } as const;

/**
 * Everything Shape knows: the config as it is now (with where each item came from) and the
 * writes. Provided on the `/settings/shape` route, so it lives as long as the editor is open.
 */
@Injectable()
export class ShapeStore {
  private readonly api = inject(ShapeApi);

  constructor() {
    registerIcons({ ...CHOICE_ICONS, ...SHAPE_ICONS });
  }

  readonly overview = rxResource({ stream: () => this.api.shape() });
  readonly busy = signal(false);
  readonly error = signal<ApiError | null>(null);
  /** Problems from the last refused save, to show under the right fields. */
  readonly issues = signal<readonly ShapeIssue[]>([]);

  readonly mode = computed(() => this.overview.value()?.mode ?? 'files');
  readonly writable = computed(() => this.overview.value()?.writable ?? false);
  /** In a config-driven deployment the first save of a visit asks "are you sure?" once. */
  readonly needsConfirm = signal(
    typeof sessionStorage !== 'undefined' && sessionStorage.getItem(CONFIRMED) === null,
  );

  items(kind: ShapeKind): ShapeItem[] {
    const o = this.overview.value();
    return o ? o.items[LISTS[kind]] : [];
  }

  item(kind: ShapeKind | 'crest', id: string): ShapeItem | undefined {
    const o = this.overview.value();
    if (!o) return undefined;
    return kind === 'crest' ? o.items.crest : this.items(kind).find((i) => i.id === id);
  }

  /** What is wrong with an item right now (a set-aside item says why), as the server saw it. */
  problems(kind: ShapeKind, id: string): ShapeIssue[] {
    const o = this.overview.value();
    return (o?.issues ?? []).filter((i) => i.item === `${kind}:${id}`);
  }

  /** The name of an item of any kind, for showing a link as words. */
  nameOf(kind: ShapeKind, id: string): string {
    return String(this.item(kind, id)?.data['name'] ?? id);
  }

  options(kind: ShapeKind): PickOption[] {
    return this.items(kind).map((i) => ({ id: i.id, name: String(i.data['name'] ?? i.id) }));
  }

  confirm(): void {
    sessionStorage.setItem(CONFIRMED, '1');
    this.needsConfirm.set(false);
  }

  /** `id` null = create. Returns whether it saved; otherwise `error`/`issues` say why. */
  save(kind: ShapeKind | 'crest', id: string | null, data: Record<string, unknown>) {
    return this.write(async () => {
      if (kind === 'crest') await firstValueFrom(this.api.shapeUpdate('crest', 'crest', data));
      else if (id === null) await firstValueFrom(this.api.shapeCreate(kind, data));
      else await firstValueFrom(this.api.shapeUpdate(kind, id, data));
    });
  }

  remove(kind: ShapeKind, id: string) {
    return this.write(() => firstValueFrom(this.api.shapeDelete(kind, id)));
  }

  /** Join two items (`kind:id` each); the server writes the link where it fits. */
  link(from: string, to: string) {
    return this.write(() => firstValueFrom(this.api.shapeLink(from, to)));
  }

  unlink(from: string, to: string) {
    return this.write(() => firstValueFrom(this.api.shapeUnlink(from, to)));
  }

  async move(kind: ShapeKind, id: string, by: -1 | 1): Promise<void> {
    const mine = this.items(kind)
      .filter((i) => i.origin === 'app')
      .map((i) => i.id);
    const from = mine.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= mine.length) return;
    const [moved] = mine.splice(from, 1);
    if (moved === undefined) return;
    mine.splice(to, 0, moved);
    await this.write(() => firstValueFrom(this.api.shapeReorder(kind, mine)));
  }

  referrers(): string[] {
    const r = this.error()?.body['referrers'];
    return Array.isArray(r) ? r.map(String) : [];
  }

  private async write(run: () => Promise<unknown>): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    this.issues.set([]);
    try {
      await run();
      this.overview.reload();
      return true;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      this.error.set(e);
      const issues = e.body['issues'];
      if (Array.isArray(issues)) this.issues.set(issues as ShapeIssue[]);
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
