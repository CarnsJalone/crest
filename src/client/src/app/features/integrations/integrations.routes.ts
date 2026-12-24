import type { Routes } from '@angular/router';
import { adminGuard } from '../../core/auth/auth.guard';

/** `/integrations`: a hub, the services crest can notify (one form each), and sign-in providers. */
export const INTEGRATIONS_ROUTES: Routes = [
  {
    path: '',
    title: 'Integrations',
    loadComponent: () => import('./integrations-hub.page').then((m) => m.IntegrationsHubPage),
  },
  {
    path: 'notifications',
    title: 'Notifications',
    loadComponent: () => import('./notifications.page').then((m) => m.NotificationsPage),
  },
  {
    path: 'notifications/help',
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
    path: 'notifications/new/:kind',
    title: 'Add a service',
    loadComponent: () => import('./integration-form.page').then((m) => m.IntegrationFormPage),
  },
  {
    path: 'notifications/:id',
    title: 'Edit a service',
    loadComponent: () => import('./integration-form.page').then((m) => m.IntegrationFormPage),
  },
];
