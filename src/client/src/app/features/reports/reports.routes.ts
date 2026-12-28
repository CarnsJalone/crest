import type { Routes } from '@angular/router';

/** `/reports/...`: one frame (title, tabs) around four lazy tabs. */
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
      // The old tab; bookmarks still land somewhere.
      { path: 'crest', redirectTo: 'overview' },
      { path: 'helps', loadComponent: () => import('./helps.page').then((m) => m.HelpsPage) },
      {
        path: 'history',
        loadComponent: () => import('./history.page').then((m) => m.HistoryPage),
      },
    ],
  },
];
