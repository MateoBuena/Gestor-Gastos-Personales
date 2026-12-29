import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { CotizacionesService } from '../../Services/cotizaciones.service';
import { ModalidadMoneda } from '../../Models/movimiento.models';

describe('HU-09: CotizacionesService con sesión simulada', () => {
  let api: CotizacionesService; let http: HttpTestingController; let token: string | null;
  beforeEach(() => {
    token = 'token-a'; TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    api = TestBed.inject(CotizacionesService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it.each([1, 2, 3])('envía modalidad %s e importe normalizado sin propietario ni datos calculados', currency => {
    api.estimar(' 001,23 ', currency as ModalidadMoneda).subscribe(); const req = http.expectOne(r => r.url === '/api/cotizaciones');
    expect(req.request.method).toBe('GET'); expect(req.request.params.keys().sort()).toEqual(['importeOriginal', 'moneda']);
    expect(req.request.params.get('importeOriginal')).toBe('1.23'); expect(req.request.params.get('moneda')).toBe(String(currency)); expect(req.request.body).toBeNull();
    expect(req.request.responseType).toBe('text'); req.flush('{"importeArs":1230}');
  });
  it('conserva centavos y cotización exactos al enviar y leer números grandes', () => {
    const next = vi.fn(); api.estimar('9999999999999999,99', 2).subscribe(next); const req = http.expectOne(r => r.url === '/api/cotizaciones');
    expect(req.request.params.get('importeOriginal')).toBe('9999999999999999.99');
    req.flush('{"importeOriginal":9999999999999999.99,"moneda":2,"importeArs":9999999999999999.99,"cotizacionAplicada":1.000001,"fechaActualizacionFuenteUtc":"2020-01-01T12:00:00.123456Z","convertidoEnUtc":"2026-12-18T12:00:00.123456Z","esEstimacion":true}');
    const result = next.mock.calls[0][0]; expect(result.importeOriginal).toBe('9999999999999999.99'); expect(result.importeArs).toBe('9999999999999999.99'); expect(result.cotizacionAplicada).toBe('1.000001');
    expect(result.moneda).toBe(2); expect(result.esEstimacion).toBe(true); expect(result.fechaActualizacionFuenteUtc).toBe('2020-01-01T12:00:00.123456Z');
  });
  it.each(['0', '-1', '0.001', '1e3', '10000000000000000'])('no consulta para un importe inválido: %s', amount => {
    const error = vi.fn(); api.estimar(amount, 2).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it('sin sesión no realiza HTTP', () => { token = null; const error = vi.fn(); api.estimar('1', 2).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true); });
  it('cada suscripción solicita una estimación nueva sin cachear', () => {
    const operation = api.estimar('1', 2); http.expectNone(() => true);
    for (const value of [1000, 1500]) { const next = vi.fn(); operation.subscribe(next); http.expectOne(r => r.url === '/api/cotizaciones').flush(`{"importeArs":${value}}`); expect(next.mock.calls[0][0].importeArs).toBe(String(value)); }
  });
  it.each([400, 503])('propaga HTTP %s de la sesión actual', status => {
    const error = vi.fn(); api.estimar('1', 2).subscribe({ error }); http.expectOne(r => r.url === '/api/cotizaciones').flush('{}', { status, statusText: 'Error' }); expect(error).toHaveBeenCalledOnce();
  });
  it('propaga un error de red para permitir reintentar', () => {
    const error = vi.fn(); api.estimar('1', 2).subscribe({ error }); http.expectOne(r => r.url === '/api/cotizaciones').error(new ProgressEvent('error')); expect(error.mock.calls[0][0].status).toBe(0);
  });
  it('un JSON malformado no se entrega como estimación', () => {
    const next = vi.fn(); const error = vi.fn(); api.estimar('1', 2).subscribe({ next, error }); http.expectOne(r => r.url === '/api/cotizaciones').flush('JSON inválido'); expect(next).not.toHaveBeenCalled(); expect(error).toHaveBeenCalledOnce();
  });
  it.each([false, true])('descarta respuestas de otra sesión (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); api.estimar('1', 2).subscribe({ next, error }); const req = http.expectOne(r => r.url === '/api/cotizaciones'); token = 'token-b';
    if (fail) req.flush('{}', { status: 503, statusText: 'Error' }); else req.flush('{"importeArs":1000}'); expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });
  it('captura la sesión al suscribirse y no al construir la operación', () => {
    token = null; const operation = api.estimar('1', 2); token = 'token-b'; const next = vi.fn(); operation.subscribe(next); http.expectOne(r => r.url === '/api/cotizaciones').flush('{"importeArs":1000}'); expect(next).toHaveBeenCalledOnce();
  });
});
