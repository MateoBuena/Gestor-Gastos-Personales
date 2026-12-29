import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { ActualizarMovimientoRequest } from '../../Models/movimiento.models';

describe('HU-06: unitarios del servicio de actualización con sesión simulada', () => {
  let http: HttpTestingController; let service: MovimientosService; let token: string | null;
  const data: ActualizarMovimientoRequest = { type: 1, categoryId: 'categoria-a', fecha: '2020-01-01', descripcion: 'Corregida', importeOriginal: '9999999999999999,99', moneda: 1 };
  beforeEach(() => {
    token = 'token-a'; TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    http = TestBed.inject(HttpTestingController); service = TestBed.inject(MovimientosService);
  });
  afterEach(() => http.verify());
  it('PUT codifica el ID y envía solo campos editables con decimal exacto', () => {
    const next = vi.fn(); service.actualizar('m/1?userId=otro', data).subscribe(next);
    const req = http.expectOne('/api/movimientos/' + encodeURIComponent('m/1?userId=otro'));
    expect(req.request.method).toBe('PUT'); expect(req.request.headers.get('Content-Type')).toBe('application/json');
    expect(req.request.body).toContain('"importeOriginal":9999999999999999.99');
    expect(Object.keys(JSON.parse(req.request.body)).sort()).toEqual(['categoryId', 'descripcion', 'fecha', 'importeOriginal', 'moneda', 'type']);
    req.flush('{"id":"m1","importeArs":9999999999999999.99,"importeOriginal":9999999999999999.99}');
    expect(next.mock.calls[0][0].importeArs).toBe('9999999999999999.99'); expect(service.cambios()).toBe(1);
  });
  it('sin sesión no realiza la petición', () => {
    token = null; const error = vi.fn(); service.actualizar('m1', data).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it.each(['0', '-1', '0.001'])('rechaza el importe %s sin HTTP', value => {
    const error = vi.fn(); service.actualizar('m1', { ...data, importeOriginal: value }).subscribe({ error });
    expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it.each([400, 404, 409, 500, 503])('HTTP %s no anuncia un guardado exitoso', status => {
    const error = vi.fn(); service.actualizar('m1', data).subscribe({ error });
    http.expectOne('/api/movimientos/m1').flush('{}', { status, statusText: 'Error' });
    expect(error).toHaveBeenCalledOnce(); expect(service.cambios()).toBe(0);
  });
  it.each([false, true])('descarta la respuesta de una sesión anterior (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); service.actualizar('m1', data).subscribe({ next, error }); const req = http.expectOne('/api/movimientos/m1'); token = 'token-b';
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"id":"m1","importeArs":1}');
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled(); expect(service.cambios()).toBe(0);
  });
  it('cada suscripción actualiza de nuevo sin conservar caché', () => {
    const observable = service.actualizar('m1', data); http.expectNone(() => true);
    for (let i = 1; i <= 2; i++) { observable.subscribe(); http.expectOne('/api/movimientos/m1').flush('{"id":"m1"}'); expect(service.cambios()).toBe(i); }
  });
});
