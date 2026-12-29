import { EMPTY, Observable, catchError, defer, filter, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export function conSesionActual<T>(
  auth: AuthService,
  solicitar: () => Observable<T>,
): Observable<T> {
  // Se captura la sesión al suscribirse; el interceptor agrega el token Bearer.
  return defer(() => {
    const token = auth.obtenerToken();
    if (token === null) {
      return throwError(() => new Error('La sesión no está disponible.'));
    }

    // No se almacenan respuestas: se descartan éxitos y errores de sesiones anteriores.
    return solicitar().pipe(
      filter(() => auth.obtenerToken() === token),
      catchError((error) => (auth.obtenerToken() === token ? throwError(() => error) : EMPTY)),
    );
  });
}
