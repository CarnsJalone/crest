import type { Routes } from '@angular/router';
import { SlipStore } from './slip.store';

export const SLIP_ROUTES: Routes = [
  {
    path: '',
    providers: [SlipStore],
    children: [
      {
        path: '',
        title: 'crest',
        loadComponent: () => import('./slip.page').then((m) => m.SlipPage),
      },
      {
        path: 'logged',
        title: 'crest',
        loadComponent: () => import('./slip-logged.page').then((m) => m.SlipLoggedPage),
      },
    ],
  },
];
