import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../Services/auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Las rutas públicas y las solicitudes ajenas a la API no requieren autenticación.
  const ruta = request.url.split(/[?#]/)[0];
  if (!ruta.startsWith('/api/') || ruta === '/api/auth/login' || ruta === '/api/auth/register') {
    return next(request);
  }

  // Se captura el token utilizado para identificar la sesión de esta solicitud.
  const auth = inject(AuthService);
  const token = auth.obtenerToken();
  const solicitud = token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  // Una respuesta antigua no debe cerrar una sesión posterior.
  return next(solicitud).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        token &&
        auth.obtenerToken() === token
      ) {
        auth.cerrarSesion(true);
      }
      return throwError(() => error);
    }),
  );
};
