import type { Routes } from '@angular/router';

/** `/support`: a hub, Trusted Contacts and Returning Notes. */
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
  {
    path: 'notes',
    title: 'Returning Notes',
    loadComponent: () => import('./notes.page').then((m) => m.NotesPage),
  },
];
