import { Routes } from '@angular/router';
import { loggedInGuard, loggedOutGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'polls' },
  {
    path: 'login',
    title: 'Log in · PollPulse',
    canActivate: [loggedOutGuard],
    loadComponent: () => import('./pages/login').then((m) => m.Login),
  },
  {
    path: 'register',
    title: 'Sign up · PollPulse',
    canActivate: [loggedOutGuard],
    loadComponent: () => import('./pages/register').then((m) => m.Register),
  },
  {
    path: 'polls',
    title: 'My polls · PollPulse',
    canActivate: [loggedInGuard],
    loadComponent: () => import('./pages/my-polls').then((m) => m.MyPolls),
  },
  {
    path: 'polls/new',
    title: 'Create poll · PollPulse',
    canActivate: [loggedInGuard],
    loadComponent: () => import('./pages/poll-form').then((m) => m.PollForm),
  },
  {
    path: 'polls/:id/edit',
    title: 'Edit poll · PollPulse',
    canActivate: [loggedInGuard],
    loadComponent: () => import('./pages/poll-form').then((m) => m.PollForm),
  },
  {
    path: 'p/:id',
    title: 'Poll · PollPulse',
    loadComponent: () => import('./pages/poll-view').then((m) => m.PollView),
  },
  { path: '**', redirectTo: '' },
];
