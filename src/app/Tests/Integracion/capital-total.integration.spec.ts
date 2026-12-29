import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CapitalTotal } from '../../Componentes/capital-total/capital-total';
import { Panel } from '../../Paginas/panel/panel';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';

// HU13: aislar el nuevo informe en los casos existentes de capital.
@Component({ selector: 'app-totales-categorias', standalone: true, template: '' })
class TotalesCategoriasStub {}

describe('HU-10: tarjeta de capital con servicios, sesión e interceptor reales', () => {
  let fixture: ComponentFixture<CapitalTotal>;
  let http: HttpTestingController;
  let auth: AuthService;
  const body = { type: 1 as const, categoryId: 'categoria', importeOriginal: '10', moneda: 1 as const, fecha: '2000-01-01', descripcion: '' };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CapitalTotal], providers: [
      provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
      provideRouter([{ path: 'panel', component: Panel }]),
    ] }).overrideComponent(Panel, { remove: { imports: [TotalesCategorias] }, add: { imports: [TotalesCategoriasStub] } }).compileComponents();
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    login();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  function login(id = 'a', token = `token-${id}`) {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: token, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  function mount() {
    fixture = TestBed.createComponent(CapitalTotal); fixture.detectChanges();
    return http.expectOne('/api/capital');
  }
  function root(): HTMLElement { return fixture.nativeElement; }
  function amount(): HTMLElement | null { return root().querySelector('.importe'); }
  function flush(value: string) {
    http.expectOne('/api/capital').flush(`{"capitalTotalArs":${value}}`); fixture.detectChanges();
  }
  function write(method: string) {
    const movements = TestBed.inject(MovimientosService);
    if (method === 'POST') movements.crear(body).subscribe({ error: () => undefined });
    else if (method === 'PUT') movements.actualizar('m1', body).subscribe({ error: () => undefined });
    else movements.eliminar('m1').subscribe({ error: () => undefined });
    return http.expectOne(method === 'POST' ? '/api/movimientos' : '/api/movimientos/m1');
  }

  it('muestra carga accesible, bloquea solicitudes duplicadas y envía JWT sin filtros', () => {
    const req = mount();
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    expect(req.request.params.keys()).toEqual([]);
    expect(root().querySelector('section')!.getAttribute('aria-busy')).toBe('true');
    expect(root().querySelector('[role="status"]')!.textContent).toContain('Consultando capital');
    const button = root().querySelector('button')!; expect(button.disabled).toBe(true); button.click();
    http.expectNone('/api/capital'); expect(amount()).toBeNull();
    req.flush('{"capitalTotalArs":0}'); fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });

  it.each([
    ['123.45', '123,45', 'positivo', 'Tenés capital disponible.', 'rgb(22, 101, 52)'],
    ['0', '0,00', 'cero', 'No hay capital disponible. Tu capital es cero.', 'rgb(75, 85, 99)'],
    ['-10.25', '-10,25', 'negativo', 'No hay capital disponible. Tu capital es negativo.', 'rgb(185, 28, 28)'],
    ['-19999999999999999.98', '-19.999.999.999.999.999,98', 'negativo', 'Tu capital es negativo.', 'rgb(185, 28, 28)'],
  ])('presenta %s con signo, formato ARS, color y estado textual', (value, formatted, state, message, color) => {
    mount().flush(`{"capitalTotalArs":${value}}`); fixture.detectChanges();
    expect(amount()!.textContent).toBe(`ARS ${formatted}`);
    expect(amount()!.classList.contains(state)).toBe(true);
    expect(getComputedStyle(amount()!).color).toBe(color);
    expect(root().querySelector('[role="status"]')!.textContent).toContain(message);
    expect(root().textContent).toContain('no depende del período seleccionado');
  });

  it.each([403, 500, 0])('un error %s elimina el monto anterior, no muestra cero y permite reintentar', status => {
    mount().flush('{"capitalTotalArs":777}'); fixture.detectChanges();
    root().querySelector('button')!.click(); fixture.detectChanges();
    expect(amount()).toBeNull(); const req = http.expectOne('/api/capital');
    if (status === 0) req.error(new ProgressEvent('error'));
    else req.flush('{"detail":"datos privados internos"}', { status, statusText: 'Error' });
    fixture.detectChanges();
    expect(root().querySelector('[role="alert"]')).not.toBeNull();
    expect(root().textContent).not.toContain('datos privados');
    expect(root().textContent).not.toContain('Tu capital es cero'); expect(amount()).toBeNull();
    root().querySelector('button')!.click(); flush('-0.01');
    expect(amount()!.textContent).toContain('-0,01');
  });

  it('una respuesta inválida muestra error y no capital cero', () => {
    mount().flush('{"capitalTotalArs":"inválido"}'); fixture.detectChanges();
    expect(amount()).toBeNull(); expect(root().querySelector('[role="alert"]')).not.toBeNull();
  });

  it.each(['POST', 'PUT', 'DELETE'])('recarga solo después de confirmar %s de un movimiento', method => {
    mount().flush('{"capitalTotalArs":10}'); fixture.detectChanges();
    const request = write(method); fixture.detectChanges(); http.expectNone('/api/capital');
    if (method === 'DELETE') request.flush(null); else request.flush('{"id":"m1","importeArs":20}');
    fixture.detectChanges(); expect(amount()).toBeNull(); flush('20');
    expect(amount()!.textContent).toBe('ARS 20,00');
  });

  it.each(['POST', 'PUT', 'DELETE'])('un %s fallido conserva el capital sin recargar', method => {
    mount().flush('{"capitalTotalArs":10}'); fixture.detectChanges();
    write(method).flush('{}', { status: 500, statusText: 'Error' }); fixture.detectChanges();
    http.expectNone('/api/capital'); expect(amount()!.textContent).toBe('ARS 10,00');
  });

  it('un movimiento confirmado cancela una lectura pendiente y usa una nueva', () => {
    const pending = mount(); write('POST').flush('{"id":"m1"}'); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); flush('15');
    expect(amount()!.textContent).toBe('ARS 15,00');
  });

  it('cerrar sesión cancela lecturas y oculta datos privados', () => {
    mount().flush('{"capitalTotalArs":777}'); fixture.detectChanges();
    root().querySelector('button')!.click(); const pending = http.expectOne('/api/capital');
    auth.cerrarSesion(); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(amount()).toBeNull();
    http.expectNone('/api/capital'); expect(root().textContent).not.toContain('777');
  });

  it('un cambio de cuenta cancela lo anterior y muestra solo el capital de la nueva', () => {
    const old = mount(); login('b'); fixture.detectChanges();
    expect(old.cancelled).toBe(true); const current = http.expectOne('/api/capital');
    expect(current.request.headers.get('Authorization')).toBe('Bearer token-b');
    current.flush('{"capitalTotalArs":-25}'); fixture.detectChanges();
    expect(amount()!.textContent).toBe('ARS -25,00');
  });

  it('un 401 limpia sesión y capital sin mostrar cero', () => {
    mount().flush('{}', { status: 401, statusText: 'Unauthorized' }); fixture.detectChanges();
    expect(auth.usuario()).toBeNull(); expect(amount()).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/iniciar-sesion'], { replaceUrl: true, queryParams: { sesion: 'expirada' } });
  });

  it('actualizar el perfil con el mismo token no vuelve a consultar capital', () => {
    mount().flush('{"capitalTotalArs":123}'); fixture.detectChanges();
    auth.obtenerPerfil().subscribe(); http.expectOne('/api/auth/me').flush({ id: 'a', email: 'nuevo@example.com' }); fixture.detectChanges();
    http.expectNone('/api/capital'); expect(amount()!.textContent).toBe('ARS 123,00');
  });

  it('destruir el componente cancela la solicitud pendiente', () => {
    const pending = mount(); fixture.destroy(); expect(pending.cancelled).toBe(true);
  });

  it('sin sesión no consulta ni presenta capital', () => {
    auth.cerrarSesion(); fixture = TestBed.createComponent(CapitalTotal); fixture.detectChanges();
    http.expectNone('/api/capital'); expect(amount()).toBeNull();
  });

  it('el panel conserva capital al cambiar parámetros de período y recibe su perfil sin otra consulta de capital', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/panel?fechaDesde=2000-01-01&fechaHasta=2000-01-31');
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'a@example.com' });
    const request = http.expectOne('/api/capital'); expect(request.request.params.keys()).toEqual([]);
    request.flush('{"capitalTotalArs":110000}'); harness.detectChanges();
    // HU11: resolver el resumen; estas aserciones siguen verificando solo capital.
    http.match(req => req.url === '/api/resumen').forEach(req => req.flush({
      fechaDesde: '2000-01-01', fechaHasta: '2000-01-31', ingresosArs: 0,
      egresosArs: 0, resultadoArs: 0, totalMovimientos: 0,
    }));
    // HU12: atender el nuevo hijo sin cambiar las comprobaciones de capital.
    harness.detectChanges();
    http.match(req => req.url === '/api/evolucion').forEach(req => req.flush({
      fechaDesde: '2000-01-01', fechaHasta: '2000-01-31', puntos: [], totalMovimientos: 0,
    }));
    expect(harness.routeNativeElement!.querySelector('.importe')!.textContent).toBe('ARS 110.000,00');
    await harness.navigateByUrl('/panel?fechaDesde=2026-12-01&fechaHasta=2026-12-31');
    http.match(req => req.url === '/api/resumen').forEach(req => req.flush({
      fechaDesde: '2026-12-01', fechaHasta: '2026-12-31', ingresosArs: 0,
      egresosArs: 0, resultadoArs: 0, totalMovimientos: 0,
    }));
    harness.detectChanges();
    http.match(req => req.url === '/api/evolucion').forEach(req => req.flush({
      fechaDesde: '2026-12-01', fechaHasta: '2026-12-31', puntos: [], totalMovimientos: 0,
    }));
    http.expectNone('/api/capital');
    expect(harness.routeNativeElement!.querySelector('.importe')!.textContent).toBe('ARS 110.000,00');
  });
});
