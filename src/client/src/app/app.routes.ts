import { isDevMode } from '@angular/core';
import type { Routes } from '@angular/router';

const dev: Routes = isDevMode()
  ? [
      {
        path: 'dev/components',
        loadComponent: () =>
          import('./features/dev/gallery.component').then((m) => m.GalleryComponent),
      },
    ]
  : [];

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layout/app-shell/app-shell.component').then((m) => m.AppShellComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'crest',
        loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent),
      },
      ...dev,
    ],
  },
  {
    path: '**',
    title: 'crest',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
