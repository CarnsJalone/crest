import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import type { ShapeIssue } from '../../core/api/models';
import { ApiError } from '../../core/http/api-error';
import { ShapeApi } from '../shape/shape-api';

export const BREAK_MINUTES = { min: 1, max: 60, fallback: 3 } as const;
export const CHECK_BACK_MINUTES = { min: 1, max: 240, fallback: 15 } as const;

/**
 * Settings › General: the app-wide numbers in `crest.yaml`. They are saved through the same Shape
 * API as everything else (the rest of the crest data is sent back unchanged), and are locked when
 * the config files own `crest.yaml`.
 */
@Injectable()
export class GeneralStore {
  private readonly api = inject(ShapeApi);

  readonly overview = rxResource({ stream: () => this.api.shape() });
  readonly busy = signal(false);
  readonly saved = signal(false);
  readonly error = signal<ApiError | null>(null);
  readonly issues = signal<readonly ShapeIssue[]>([]);

  private readonly crest = computed(() => this.overview.value()?.items.crest);
  /** Where the values come from: files lock the page. */
  readonly locked = computed(() => {
    const o = this.overview.value();
    return !!o && (!o.writable || o.items.crest.origin === 'file');
  });
  readonly savingOff = computed(() => {
    const o = this.overview.value();
    return !!o && !o.writable;
  });
  readonly breakMinutes = computed(() =>
    Number(this.crest()?.data['break_minutes'] ?? BREAK_MINUTES.fallback),
  );
  readonly checkBackMinutes = computed(() =>
    Number(this.crest()?.data['check_back_minutes'] ?? CHECK_BACK_MINUTES.fallback),
  );

  /** Save both numbers, keeping everything else in `crest.yaml` as it is. */
  async save(breakMinutes: number, checkBackMinutes: number): Promise<boolean> {
    const crest = this.crest();
    if (!crest || this.locked()) return false;
    this.busy.set(true);
    this.saved.set(false);
    this.error.set(null);
    this.issues.set([]);
    try {
      await firstValueFrom(
        this.api.shapeUpdate('crest', 'crest', {
          ...crest.data,
          break_minutes: breakMinutes,
          check_back_minutes: checkBackMinutes,
        }),
      );
      this.overview.reload();
      this.saved.set(true);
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

  /** What the last refused save said about one field (a JSON pointer such as `/break_minutes`). */
  messages(field: string): string[] {
    return [
      ...new Set(
        this.issues()
          .filter((i) => i.severity === 'error' && i.field.startsWith(field))
          .map((i) => i.message),
      ),
    ];
  }
}
