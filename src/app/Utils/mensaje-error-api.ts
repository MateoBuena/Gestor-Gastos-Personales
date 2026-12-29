import { HttpErrorResponse } from '@angular/common/http';

export function mensajeErrorApi(error: unknown): string {
  // Solo se interpreta el estado de errores HTTP conocidos.
  if (error instanceof HttpErrorResponse) {
    switch (error.status) {
      case 0:
        return 'No se pudo conectar con el servidor. Verificá tu conexión e intentá nuevamente.';
      case 401:
        return 'Tu sesión expiró. Iniciá sesión nuevamente.';
      case 403:
        return 'No tenés permiso para realizar esta acción.';
      case 404:
        return 'El recurso solicitado no está disponible.';
    }
  }

  // Se usa un mensaje genérico sin exponer información del servidor.
  return 'Ocurrió un error. Intentá nuevamente.';
}
