import type { Routes } from '@angular/router';

/** `/settings`: the hub, and the pages under it. Shape lives here; Integrations joins it next. */
export const SETTINGS_ROUTES: Routes = [
  {
    path: '',
    title: 'Settings',
    loadComponent: () => import('./settings.page').then((m) => m.SettingsPage),
  },
  {
    path: 'general',
    title: 'General',
    loadComponent: () => import('./general.page').then((m) => m.GeneralPage),
  },
  {
    path: 'integrations',
    loadChildren: () =>
      import('../integrations/integrations.routes').then((m) => m.INTEGRATIONS_ROUTES),
  },
  {
    path: 'shape',
    loadChildren: () => import('../shape/shape.routes').then((m) => m.SHAPE_ROUTES),
  },
];
