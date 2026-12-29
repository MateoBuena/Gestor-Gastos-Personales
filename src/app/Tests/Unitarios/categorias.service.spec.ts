import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { CategoriasService } from '../../Services/categorias.service';

describe('HU-03: CategoriasService con sesión simulada', () => {
  let service: CategoriasService;
  let http: HttpTestingController;
  let token: string | null;
  beforeEach(() => {
    token = 'token-a';
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { obtenerToken: () => token } }],
    });
    service = TestBed.inject(CategoriasService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it.each(['lista', 'detalle'])('sin sesión rechaza %s sin realizar una petición', (kind) => {
    token = null;
    const error = vi.fn();
    const observable: Observable<unknown> = kind === 'lista' ? service.obtenerTodas() : service.obtenerPorId('categoria-a');
    observable.subscribe({ error });
    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });
  it('la consulta diferida no envía peticiones antes de suscribirse', () => {
    const observable = service.obtenerTodas();
    http.expectNone(() => true);
    observable.subscribe();
    http.expectOne('/api/categorias').flush([]);
  });
  it('codifica el identificador sin permitir inyectar parámetros de propietario', () => {
    const id = 'categoria/ajena?UserId=otro#fragmento';
    service.obtenerPorId(id).subscribe();
    const request = http.expectOne('/api/categorias/' + encodeURIComponent(id));
    expect(request.request.params.keys()).toEqual([]);
    expect(request.request.body).toBeNull();
    request.flush({ id, name: 'Propia', type: 1, isArchived: false });
  });
  it('no reutiliza una lista en caché entre suscripciones', () => {
    const observable = service.obtenerTodas();
    const first = vi.fn();
    observable.subscribe(first);
    http.expectOne('/api/categorias').flush([{ id: 'a', name: 'Primera', type: 1, isArchived: false }]);
    const second = vi.fn();
    observable.subscribe(second);
    expect(second).not.toHaveBeenCalled();
    http.expectOne('/api/categorias').flush([]);
    expect(second).toHaveBeenCalledWith([]);
  });
  it.each(['lista', 'detalle'])('descarta la respuesta de %s si cambia la sesión', (kind) => {
    const next = vi.fn();
    const complete = vi.fn();
    const observable: Observable<unknown> = kind === 'lista' ? service.obtenerTodas() : service.obtenerPorId('categoria-a');
    observable.subscribe({ next, complete });
    const req = http.expectOne(kind === 'lista' ? '/api/categorias' : '/api/categorias/categoria-a');
    token = 'token-b';
    req.flush(kind === 'lista' ? [{ id: 'categoria-a' }] : { id: 'categoria-a' });
    expect(next).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledOnce();
  });
});
