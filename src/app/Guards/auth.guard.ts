import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../Services/auth.service';

// Protege la navegación; la API debe autorizar siempre cada solicitud.
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.obtenerToken() ? true : router.createUrlTree(['/iniciar-sesion']);
};

// Evita acceder al inicio de sesión y al registro cuando ya hay una sesión activa.
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.obtenerToken() ? router.createUrlTree(['/panel']) : true;
};
