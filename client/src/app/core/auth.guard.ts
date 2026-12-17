import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from './auth';

export const loggedInGuard: CanActivateFn = (_route, state) =>
  inject(Auth).user()
    ? true
    : inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

export const loggedOutGuard: CanActivateFn = () =>
  inject(Auth).user() ? inject(Router).createUrlTree(['/polls']) : true;
