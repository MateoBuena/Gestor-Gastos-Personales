import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { BalanceService } from '../../Services/balance.service';

describe('HU-15: BalanceService con sesión simulada', () => {
  let api: BalanceService; let http: HttpTestingController; let token: string | null;
  const input = { fechaCorte: '2000-01-03', saldoRealArs: '110000' };
  beforeEach(() => {
    token = 'token-a'; TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    api = TestBed.inject(BalanceService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('POST envía solo corte y saldo decimal en cuerpo sin propietario, cálculo ni saldo en URL', () => {
    const extra = { ...input, userId: 'otro', capitalRegistradoArs: '1', diferenciaArs: '1', fechaDesde: '2000-01-01' }; api.verificar(extra).subscribe();
    const req = http.expectOne('/api/balance/verificar'); expect(req.request.method).toBe('POST'); expect(req.request.params.keys()).toEqual([]);
    expect(req.request.body).toBe('{"fechaCorte":"2000-01-03","saldoRealArs":110000.00}'); expect(req.request.headers.get('Content-Type')).toBe('application/json'); expect(req.request.responseType).toBe('text'); req.flush('{}');
  });
  it('envía y lee todos los importes grandes sin perder el centavo de diferencia', () => {
    const next = vi.fn(); api.verificar({ ...input, saldoRealArs: '19999999999999999.99' }).subscribe(next);
    const req = http.expectOne('/api/balance/verificar'); expect(req.request.body).toContain('19999999999999999.99');
    req.flush('{"fechaCorte":"2000-01-03","ingresosArs":19999999999999999.98,"egresosArs":0,"capitalRegistradoArs":19999999999999999.98,"saldoRealArs":19999999999999999.99,"diferenciaArs":0.01}');
    expect(next.mock.calls[0][0]).toEqual({ fechaCorte: '2000-01-03', ingresosArs: '19999999999999999.98', egresosArs: '0', capitalRegistradoArs: '19999999999999999.98', saldoRealArs: '19999999999999999.99', diferenciaArs: '0.01' });
  });
  it.each([['+1,23', '1.23'], ['-0,00', '0.00'], ['-1,23', '-1.23']])('envía saldo %s normalizado como número JSON exacto', (value, normalized) => {
    api.verificar({ ...input, saldoRealArs: value }).subscribe(); const req = http.expectOne('/api/balance/verificar'); expect(req.request.body).toBe(`{"fechaCorte":"2000-01-03","saldoRealArs":${normalized}}`); req.flush('{}');
  });
  it.each(['0.001', '79228162514264337593543950336'])('saldo inválido %s no inicia HTTP', saldoRealArs => {
    const error = vi.fn(); api.verificar({ ...input, saldoRealArs }).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it('sin sesión no consulta', () => {
    token = null; const error = vi.fn(); api.verificar(input).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it('captura sesión al suscribirse y cada verificación consulta sin caché', () => {
    token = null; const operation = api.verificar(input); token = 'token-b';
    for (const amount of [0, 1]) { const next = vi.fn(); operation.subscribe(next); http.expectOne('/api/balance/verificar').flush(`{"diferenciaArs":${amount}}`); expect(next.mock.calls[0][0].diferenciaArs).toBe(String(amount)); }
  });
  it.each([400, 401, 403, 500])('propaga HTTP %s sin devolver una coincidencia falsa', status => {
    const next = vi.fn(); const error = vi.fn(); api.verificar(input).subscribe({ next, error }); http.expectOne('/api/balance/verificar').flush('{}', { status, statusText: 'Error' });
    expect(next).not.toHaveBeenCalled(); expect(error.mock.calls[0][0].status).toBe(status);
  });
  it('red y JSON malformado producen error', () => {
    for (const network of [true, false]) { const next = vi.fn(); const error = vi.fn(); api.verificar(input).subscribe({ next, error }); const req = http.expectOne('/api/balance/verificar');
      if (network) req.error(new ProgressEvent('error')); else req.flush('JSON inválido'); expect(next).not.toHaveBeenCalled(); expect(error).toHaveBeenCalledOnce(); }
  });
  it.each([false, true])('descarta respuesta de otra sesión (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); api.verificar(input).subscribe({ next, error }); const req = http.expectOne('/api/balance/verificar'); token = 'token-b';
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"diferenciaArs":0}'); expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });
});
