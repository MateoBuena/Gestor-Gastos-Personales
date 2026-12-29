import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { CapitalService } from '../../Services/capital.service';

describe('HU-10: CapitalService con sesión simulada', () => {
  let api: CapitalService;
  let http: HttpTestingController;
  let token: string | null;
  beforeEach(() => {
    token = 'token-a';
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    api = TestBed.inject(CapitalService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('GET privado no envía propietario, filtros, período ni cuerpo', () => {
    api.obtener().subscribe();
    const req = http.expectOne('/api/capital');
    expect(req.request.method).toBe('GET'); expect(req.request.params.keys()).toEqual([]);
    expect(req.request.body).toBeNull(); expect(req.request.responseType).toBe('text');
    req.flush('{"capitalTotalArs":0}');
  });

  it.each(['0', '-0.01', '19999999999999999.98', '-19999999999999999.98'])('conserva el valor exacto %s', value => {
    const next = vi.fn(); api.obtener().subscribe(next);
    http.expectOne('/api/capital').flush(`{"capitalTotalArs":${value}}`);
    expect(next).toHaveBeenCalledWith({ capitalTotalArs: value });
  });

  it.each(['{}', '{"capitalTotalArs":null}', '{"capitalTotalArs":"inválido"}', '{"capitalTotalArs":1.001}', 'JSON inválido'])('no entrega datos inválidos como capital: %s', body => {
    const next = vi.fn(); const error = vi.fn(); api.obtener().subscribe({ next, error });
    http.expectOne('/api/capital').flush(body);
    expect(next).not.toHaveBeenCalled(); expect(error).toHaveBeenCalledOnce();
  });

  it('sin sesión no consulta', () => {
    token = null; const error = vi.fn(); api.obtener().subscribe({ error });
    http.expectNone(() => true); expect(error).toHaveBeenCalledOnce();
  });

  it('captura la sesión al suscribirse y cada suscripción consulta sin caché', () => {
    token = null; const operation = api.obtener(); token = 'token-b';
    for (const value of ['10', '-20']) {
      const next = vi.fn(); operation.subscribe(next);
      http.expectOne('/api/capital').flush(`{"capitalTotalArs":${value}}`);
      expect(next).toHaveBeenCalledWith({ capitalTotalArs: value });
    }
  });

  it.each([401, 403, 500])('propaga HTTP %s de la sesión actual sin devolver cero', status => {
    const next = vi.fn(); const error = vi.fn(); api.obtener().subscribe({ next, error });
    http.expectOne('/api/capital').flush('{}', { status, statusText: 'Error' });
    expect(next).not.toHaveBeenCalled(); expect(error.mock.calls[0][0].status).toBe(status);
  });

  it('propaga el error de red', () => {
    const error = vi.fn(); api.obtener().subscribe({ error });
    http.expectOne('/api/capital').error(new ProgressEvent('error'));
    expect(error.mock.calls[0][0].status).toBe(0);
  });

  it.each([false, true])('descarta éxito/error de una sesión anterior (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); api.obtener().subscribe({ next, error });
    const req = http.expectOne('/api/capital'); token = 'token-b';
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"capitalTotalArs":777}');
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });
});
