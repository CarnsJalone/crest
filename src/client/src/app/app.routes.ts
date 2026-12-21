import { inject, isDevMode } from '@angular/core';
import { Router } from '@angular/router';
import type { RedirectFunction, Routes } from '@angular/router';

/** Redirect an old URL, keeping its query string (a string `redirectTo` drops it). */
const moved =
  (to: (params: Record<string, string>) => string): RedirectFunction =>
  ({ params, queryParams }) =>
    inject(Router).createUrlTree([to(params)], { queryParams });

const dev: Routes = isDevMode()
  ? [
      {
        path: 'dev/components',
        loadComponent: () =>
          import('./features/dev/gallery.component').then((m) => m.GalleryComponent),
      },
    ]
  : [];

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layout/app-shell/app-shell.component').then((m) => m.AppShellComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'crest',
        loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'reports',
        loadChildren: () =>
          import('./features/reports/reports.routes').then((m) => m.REPORTS_ROUTES),
      },
      {
        path: 'settings',
        loadChildren: () =>
          import('./features/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
      },
      // Shape moved under Settings; keep old links and bookmarks working.
      { path: 'shape', pathMatch: 'full', redirectTo: moved(() => '/settings/shape') },
      { path: 'shape/map', redirectTo: moved(() => '/settings/shape/map') },
      {
        path: 'shape/:kind/:id',
        redirectTo: moved((p) => `/settings/shape/${p['kind']}/${p['id']}`),
      },
      ...dev,
    ],
  },
  {
    path: '',
    loadComponent: () =>
      import('./layout/flow-shell/flow-shell.component').then((m) => m.FlowShellComponent),
    children: [
      {
        path: 'checked-in',
        title: 'crest',
        loadComponent: () =>
          import('./features/checked-in/checked-in.page').then((m) => m.CheckedInPage),
      },
      {
        path: 'slip',
        loadChildren: () => import('./features/slip/slip.routes').then((m) => m.SLIP_ROUTES),
      },
      {
        path: 's/:sid',
        loadChildren: () => import('./features/wave/wave.routes').then((m) => m.WAVE_ROUTES),
      },
    ],
  },
  {
    path: '**',
    title: 'crest',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
