import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Deployment } from '../api/models';
import { detectDevice, type Device } from './device';
import { NAVIGATOR } from './navigator';

export interface DeploymentContext extends Device {
  readonly type: Deployment['type'];
}

/**
 * Where crest runs and what is in hand. Later OS- or browser-specific APIs hang off this one.
 */
@Injectable({ providedIn: 'root' })
export class DeploymentService {
  private readonly http = inject(HttpClient);
  private readonly navigator = inject(NAVIGATOR);
  private type: Promise<Deployment['type']> | null = null;

  async getDeploymentContext(): Promise<DeploymentContext> {
    this.type ??= firstValueFrom(this.http.get<Deployment>('/api/v1/deployment')).then(
      (d) => d.type,
      (e: unknown) => {
        this.type = null; // try again next time
        throw e;
      },
    );
    const { userAgent, maxTouchPoints } = this.navigator;
    return { type: await this.type, ...detectDevice(userAgent, maxTouchPoints) };
  }
}
