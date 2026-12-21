import type { Routes } from '@angular/router';
import { ShapeStore } from './shape.store';

/** `/settings/shape`: the overview, and one form for creating or editing an item. */
export const SHAPE_ROUTES: Routes = [
  {
    path: '',
    providers: [ShapeStore],
    children: [
      {
        path: '',
        title: 'Shape',
        loadComponent: () => import('./shape.page').then((m) => m.ShapePage),
      },
      {
        path: 'map',
        title: 'Shape',
        loadComponent: () => import('./map.page').then((m) => m.MapPage),
      },
      {
        path: ':kind/new',
        title: 'Shape',
        loadComponent: () => import('./item-form.page').then((m) => m.ItemFormPage),
      },
      {
        path: ':kind/:id',
        title: 'Shape',
        loadComponent: () => import('./item-form.page').then((m) => m.ItemFormPage),
      },
    ],
  },
];
