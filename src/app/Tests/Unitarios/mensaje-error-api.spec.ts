import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';

describe('HU-03: mensajes de API sin información privada', () => {
  it.each([
    [0, 'No se pudo conectar con el servidor. Verificá tu conexión e intentá nuevamente.'],
    [401, 'Tu sesión expiró. Iniciá sesión nuevamente.'],
    [403, 'No tenés permiso para realizar esta acción.'],
    [404, 'El recurso solicitado no está disponible.'],
    [500, 'Ocurrió un error. Intentá nuevamente.'],
  ])('traduce HTTP %s sin mostrar cuerpo ni URL sensibles', (status, expected) => {
    const error = new HttpErrorResponse({ status, url: '/api/categorias/identificador-privado', error: { detail: 'datos de otro usuario', stack: 'servidor interno' } });
    expect(mensajeErrorApi(error)).toBe(expected);
    expect(mensajeErrorApi(error)).not.toContain('privado');
    expect(mensajeErrorApi(error)).not.toContain('otro usuario');
    expect(mensajeErrorApi(error)).not.toContain('servidor interno');
  });
  it.each([null, undefined, new Error('secreto'), { status: 404, detail: 'secreto' }, 'secreto'])('un error desconocido devuelve un mensaje genérico: %j', (error) => {
    expect(mensajeErrorApi(error)).toBe('Ocurrió un error. Intentá nuevamente.');
  });
});
