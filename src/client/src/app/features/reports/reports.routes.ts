import type { Routes } from '@angular/router';

/** `/reports/...`: one frame (title, range, tabs) around five lazy tabs. */
export const REPORTS_ROUTES: Routes = [
  {
    path: '',
    title: 'Your waves',
    loadComponent: () => import('./reports.page').then((m) => m.ReportsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      {
        path: 'overview',
        loadComponent: () => import('./overview.page').then((m) => m.OverviewPage),
      },
      {
        path: 'patterns',
        loadComponent: () => import('./patterns.page').then((m) => m.PatternsPage),
      },
      { path: 'crest', loadComponent: () => import('./crest.page').then((m) => m.CrestPage) },
      { path: 'helps', loadComponent: () => import('./helps.page').then((m) => m.HelpsPage) },
      {
        path: 'history',
        loadComponent: () => import('./history.page').then((m) => m.HistoryPage),
      },
    ],
  },
];
