import type { Routes } from '@angular/router';
import type { RiddenPage } from './ridden.page';
import { wave } from './wave.guards';
import { WaveStore } from './wave.store';

/** `/s/:sid/...`: one craving session. Each step guards itself, so reloads and back always work. */
export const WAVE_ROUTES: Routes = [
  {
    path: '',
    providers: [WaveStore],
    children: [
      {
        path: '',
        title: 'crest',
        canActivate: [wave('live')],
        loadComponent: () => import('./swells.page').then((m) => m.SwellsPage),
      },
      {
        path: 'rate',
        title: 'crest',
        canActivate: [wave('rating')],
        loadComponent: () => import('./rate.page').then((m) => m.RatePage),
      },
      {
        path: 'w',
        title: 'crest',
        canActivate: [wave('swell')],
        loadComponent: () => import('./swell.page').then((m) => m.SwellPage),
      },
      {
        path: 'b/:breakId',
        title: 'crest',
        canActivate: [wave('break')],
        loadComponent: () => import('./break.page').then((m) => m.BreakPage),
      },
      {
        path: 'close',
        title: 'crest',
        canActivate: [wave('close')],
        loadComponent: () => import('./close.page').then((m) => m.ClosePage),
      },
      {
        path: 'after',
        title: 'crest',
        canActivate: [wave('after')],
        loadComponent: () => import('./capsize-close.page').then((m) => m.CapsizeClosePage),
      },
      {
        path: 'still',
        title: 'crest',
        canActivate: [wave('live')],
        loadComponent: () => import('./still-riding.page').then((m) => m.StillRidingPage),
      },
      {
        path: 'ridden',
        title: 'crest',
        canActivate: [wave('ridden')],
        // Leaving saves the note; there is no button for it.
        canDeactivate: [(page: RiddenPage) => page.leave()],
        loadComponent: () => import('./ridden.page').then((m) => m.RiddenPage),
      },
    ],
  },
];
