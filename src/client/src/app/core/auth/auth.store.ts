import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AuthStatus, Me } from '../api/models';
import { AuthApi } from './auth-api';

/**
 * Who is signed in. Loaded once before the app starts, so guards and pages can read it
 * synchronously. `me` is null while signed out; `status` is what the sign-in page needs.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(AuthApi);
  private readonly injector = inject(Injector);

  readonly me = signal<Me | null>(null);
  readonly status = signal<AuthStatus | null>(null);
  readonly ready = signal(false);

  readonly signedIn = computed(() => this.me() !== null);
  readonly isAdmin = computed(() => this.me()?.role === 'admin');

  /** Ask the server who this is. A 401 is an answer ("nobody"), not a failure. */
  async load(): Promise<void> {
    try {
      this.me.set(await firstValueFrom(this.api.me()));
    } catch {
      this.me.set(null);
    }
    if (!this.me()) await this.loadStatus();
    this.ready.set(true);
  }

  async loadStatus(): Promise<void> {
    try {
      this.status.set(await firstValueFrom(this.api.status()));
    } catch {
      this.status.set(null);
    }
  }

  /** Called with the account after a successful sign-in, setup, or edit of your own details. */
  set(me: Me): void {
    this.me.set(me);
  }

  /** The session ended somewhere else (a 401): forget the account and go sign in, then come back. */
  expire(): void {
    if (!this.me()) return;
    this.me.set(null);
    const router = this.injector.get(Router);
    const next = router.url;
    void this.loadStatus();
    void router.navigate(['/login'], { queryParams: next && next !== '/' ? { next } : {} });
  }

  /** Sign out. A provider that wants to end its own session sends us there; else go to /login. */
  async signOut(): Promise<void> {
    let redirect: string | null | undefined;
    try {
      redirect = (await firstValueFrom(this.api.logout())).redirect;
    } catch {
      redirect = null; // the session is gone either way; fall through to the sign-in page
    }
    this.me.set(null);
    await this.loadStatus();
    if (redirect) {
      window.location.assign(redirect);
      return;
    }
    await this.injector.get(Router).navigateByUrl('/login');
  }
}
