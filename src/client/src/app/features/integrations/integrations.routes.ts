import type { Routes } from '@angular/router';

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
