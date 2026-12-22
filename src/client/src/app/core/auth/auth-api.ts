import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  AuthProvider,
  AuthStatus,
  Device,
  Me,
  MeUpdate,
  ProviderDiscovery,
  User,
  UserCreate,
  UserUpdate,
} from '../api/models';

const V1 = '/api/v1';

/** Sign-in, account, user and provider calls. Small and typed; the stores hold the state. */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  status = (): Observable<AuthStatus> => this.http.get<AuthStatus>(`${V1}/auth/status`);
  setup = (body: {
    username: string;
    password: string;
    display_name?: string;
    timezone?: string;
  }): Observable<Me> => this.http.post<Me>(`${V1}/auth/setup`, body);
  login = (username: string, password: string): Observable<Me> =>
    this.http.post<Me>(`${V1}/auth/login`, { username, password });
  logout = (): Observable<{ redirect?: string | null }> =>
    this.http.post<{ redirect?: string | null }>(`${V1}/auth/logout`, {});

  me = (): Observable<Me> => this.http.get<Me>(`${V1}/auth/me`);
  updateMe = (body: MeUpdate): Observable<Me> => this.http.patch<Me>(`${V1}/auth/me`, body);
  changePassword = (body: { current?: string | null; new: string }): Observable<void> =>
    this.http.post<void>(`${V1}/auth/me/password`, body);
  devices = (): Observable<Device[]> => this.http.get<Device[]>(`${V1}/auth/me/sessions`);
  signOutOthers = (): Observable<void> =>
    this.http.post<void>(`${V1}/auth/me/sessions/sign-out-others`, {});
  revokeDevice = (id: string): Observable<void> =>
    this.http.delete<void>(`${V1}/auth/me/sessions/${id}`);
  disconnect = (identityId: string): Observable<void> =>
    this.http.delete<void>(`${V1}/auth/me/identities/${identityId}`);

  users = (): Observable<User[]> => this.http.get<User[]>(`${V1}/users`);
  createUser = (body: UserCreate): Observable<User> => this.http.post<User>(`${V1}/users`, body);
  updateUser = (id: string, body: UserUpdate): Observable<User> =>
    this.http.patch<User>(`${V1}/users/${id}`, body);
  deleteUser = (id: string): Observable<void> => this.http.delete<void>(`${V1}/users/${id}`);
  setUserPassword = (id: string, password: string): Observable<void> =>
    this.http.post<void>(`${V1}/users/${id}/password`, { password });
  signUserOut = (id: string): Observable<void> =>
    this.http.post<void>(`${V1}/users/${id}/sign-out`, {});

  settings = (): Observable<{ local_login: boolean }> =>
    this.http.get<{ local_login: boolean }>(`${V1}/auth/settings`);
  updateSettings = (local_login: boolean): Observable<{ local_login: boolean }> =>
    this.http.patch<{ local_login: boolean }>(`${V1}/auth/settings`, { local_login });
  providers = (): Observable<AuthProvider[]> =>
    this.http.get<AuthProvider[]>(`${V1}/auth/providers`);
  provider = (id: string): Observable<AuthProvider> =>
    this.http.get<AuthProvider>(`${V1}/auth/providers/${id}`);
  createProvider = (body: {
    id: string;
    name: string;
    enabled: boolean;
    config: Record<string, unknown>;
  }): Observable<AuthProvider> => this.http.post<AuthProvider>(`${V1}/auth/providers`, body);
  updateProvider = (
    id: string,
    body: { name?: string; enabled?: boolean; config?: Record<string, unknown> },
  ): Observable<AuthProvider> => this.http.patch<AuthProvider>(`${V1}/auth/providers/${id}`, body);
  deleteProvider = (id: string): Observable<void> =>
    this.http.delete<void>(`${V1}/auth/providers/${id}`);
  testProvider = (id: string): Observable<{ ok: boolean; error?: string | null }> =>
    this.http.post<{ ok: boolean; error?: string | null }>(`${V1}/auth/providers/${id}/test`, {});
  discover = (issuer: string): Observable<ProviderDiscovery> =>
    this.http.post<ProviderDiscovery>(`${V1}/auth/providers/discover`, { issuer });
}
