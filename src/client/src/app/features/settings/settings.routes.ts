import type { Routes } from '@angular/router';
import { adminGuard } from '../../core/auth/auth.guard';

/** `/settings`: the hub, and the pages under it. Shape lives here; Integrations joins it next. */
export const SETTINGS_ROUTES: Routes = [
  {
    path: '',
    title: 'Settings',
    loadComponent: () => import('./settings.page').then((m) => m.SettingsPage),
  },
  {
    path: 'account',
    title: 'Account',
    loadComponent: () => import('../account/account.page').then((m) => m.AccountPage),
  },
  {
    path: 'users',
    title: 'Users',
    canActivate: [adminGuard],
    loadComponent: () => import('../users/users.page').then((m) => m.UsersPage),
  },
  {
    path: 'general',
    title: 'General',
    canActivate: [adminGuard],
    loadComponent: () => import('./general.page').then((m) => m.GeneralPage),
  },
  {
    path: 'integrations',
    loadChildren: () =>
      import('../integrations/integrations.routes').then((m) => m.INTEGRATIONS_ROUTES),
  },
  {
    path: 'shape',
    canActivate: [adminGuard],
    loadChildren: () => import('../shape/shape.routes').then((m) => m.SHAPE_ROUTES),
  },
];
