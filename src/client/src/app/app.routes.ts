import { isDevMode } from '@angular/core';
import type { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';

const dev: Routes = isDevMode()
  ? [
      {
        path: 'dev/components',
        loadComponent: () =>
          import('./features/dev/gallery.component').then((m) => m.GalleryComponent),
      },
      {
        path: 'dev/games',
        title: 'Game lab',
        loadComponent: () => import('./features/dev/game-lab.page').then((m) => m.GameLabPage),
      },
    ]
  : [];

export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'setup',
    title: 'Welcome to crest',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/setup.page').then((m) => m.SetupPage),
  },
  {
    path: '',
    canActivate: [authGuard],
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
        path: 'support',
        loadChildren: () =>
          import('./features/support/support.routes').then((m) => m.SUPPORT_ROUTES),
      },
      {
        path: 'integrations',
        loadChildren: () =>
          import('./features/integrations/integrations.routes').then((m) => m.INTEGRATIONS_ROUTES),
      },
      // Integrations moved out of Settings; an absolute redirect drops what is left over, so each is spelled out.
      {
        path: 'settings/integrations',
        pathMatch: 'full',
        redirectTo: '/integrations/notifications',
      },
      { path: 'settings/integrations/help', redirectTo: '/integrations/notifications/help' },
      {
        path: 'settings/integrations/new/:kind',
        redirectTo: '/integrations/notifications/new/:kind',
      },
      {
        path: 'settings/integrations/authentication',
        pathMatch: 'full',
        redirectTo: '/integrations/authentication',
      },
      {
        path: 'settings/integrations/authentication/:id',
        redirectTo: '/integrations/authentication/:id',
      },
      { path: 'settings/integrations/:id', redirectTo: '/integrations/notifications/:id' },
      {
        path: 'settings',
        loadChildren: () =>
          import('./features/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
      },
      // Shape moved under Settings; keep old links and bookmarks working.
      { path: 'shape', pathMatch: 'full', redirectTo: '/settings/shape' },
      { path: 'shape/map', redirectTo: '/settings/shape/map' },
      { path: 'shape/:kind/:id', redirectTo: '/settings/shape/:kind/:id' },
      ...dev,
    ],
  },
  {
    path: '',
    canActivate: [authGuard],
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
