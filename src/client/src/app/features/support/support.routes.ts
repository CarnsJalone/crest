import type { Routes } from '@angular/router';

/** `/support`: a hub and Trusted Contacts. */
export const SUPPORT_ROUTES: Routes = [
  {
    path: '',
    title: 'Support',
    loadComponent: () => import('./support-hub.page').then((m) => m.SupportHubPage),
  },
  {
    path: 'trusted-contacts',
    title: 'Trusted Contacts',
    loadComponent: () => import('./trusted-contacts.page').then((m) => m.TrustedContactsPage),
  },
];
