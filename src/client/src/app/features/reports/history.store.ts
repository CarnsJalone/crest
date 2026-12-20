import { Injectable, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { HistoryItem } from '../../core/api/models';
import { ReportsStore } from './reports.store';

export type Kind = 'craving' | 'ok_checkin' | undefined;
const PAGE = 20;

/** Paged session list: the first page follows the range and filter, "Load more" appends. */
@Injectable()
export class HistoryStore {
  private readonly api = inject(ApiClient);
  private readonly reports = inject(ReportsStore);

  readonly kind = signal<Kind>(undefined);
  readonly loadingMore = signal(false);
  readonly failed = signal(false);

  private readonly first = rxResource({
    params: () => ({ query: this.reports.query(), kind: this.kind() }),
    stream: ({ params }) => this.api.history({ ...params.query, kind: params.kind, limit: PAGE }),
  });
  readonly loading = this.first.isLoading;
  readonly error = this.first.error;

  readonly items = linkedSignal<HistoryItem[]>(() => this.first.value()?.items ?? []);
  readonly cursor = linkedSignal<string | null>(() => this.first.value()?.next_cursor ?? null);
  readonly loaded = () => this.first.hasValue();

  async more(): Promise<void> {
    const cursor = this.cursor();
    if (!cursor || this.loadingMore()) return;
    const first = this.first.value();
    this.loadingMore.set(true);
    this.failed.set(false);
    try {
      const page = await firstValueFrom(
        this.api.history({ ...this.reports.query(), kind: this.kind(), cursor, limit: PAGE }),
      );
      if (this.first.value() !== first) return; // range or filter changed meanwhile: drop the stale page
      this.items.update((all) => [...all, ...page.items]);
      this.cursor.set(page.next_cursor);
    } catch {
      this.failed.set(true);
    } finally {
      this.loadingMore.set(false);
    }
  }
}
