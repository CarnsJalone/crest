import type { Routes } from '@angular/router';
import { adminGuard } from '../../core/auth/auth.guard';

/** `/settings/integrations`: the connected services, and one form to add or change each. */
export const INTEGRATIONS_ROUTES: Routes = [
  {
    path: '',
    title: 'Integrations',
    loadComponent: () => import('./integrations.page').then((m) => m.IntegrationsPage),
  },
  {
    path: 'help',
    title: 'Setup and troubleshooting',
    loadComponent: () => import('./setup-help.page').then((m) => m.SetupHelpPage),
  },
  {
    path: 'authentication',
    title: 'Authentication',
    canActivate: [adminGuard],
    loadComponent: () => import('./auth/authentication.page').then((m) => m.AuthenticationPage),
  },
  {
    path: 'authentication/new',
    title: 'Add a sign-in provider',
    canActivate: [adminGuard],
    loadComponent: () => import('./auth/provider-form.page').then((m) => m.ProviderFormPage),
  },
  {
    path: 'authentication/:id',
    title: 'Edit a sign-in provider',
    canActivate: [adminGuard],
    loadComponent: () => import('./auth/provider-form.page').then((m) => m.ProviderFormPage),
  },
  {
    path: 'new/:kind',
    title: 'Add a service',
    loadComponent: () => import('./integration-form.page').then((m) => m.IntegrationFormPage),
  },
  {
    path: ':id',
    title: 'Edit a service',
    loadComponent: () => import('./integration-form.page').then((m) => m.IntegrationFormPage),
  },
];
