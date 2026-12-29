import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filter, firstValueFrom, take } from 'rxjs';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { PeriodoService } from '../../Services/periodo.service';
import { Panel } from '../../Paginas/panel/panel';
import { EvolucionPeriodo } from '../../Componentes/evolucion-periodo/evolucion-periodo';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';

// Aísla el gráfico HU12 para conservar el alcance de la suite HU11.
@Component({ selector: 'app-evolucion-periodo', template: '', standalone: true })
class EvolucionPeriodoStub {}

// HU13: el informe no forma parte de los casos existentes del resumen.
@Component({ selector: 'app-totales-categorias', template: '', standalone: true })
class TotalesCategoriasStub {}

describe('HU-11: resumen, selector, panel, sesión y navegación reales', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController; let auth: AuthService;
  const january = '/panel?fechaDesde=2000-01-01&fechaHasta=2000-01-31';
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes), provideLocationMocks()] })
      .overrideComponent(Panel, { remove: { imports: [EvolucionPeriodo, TotalesCategorias] }, add: { imports: [EvolucionPeriodoStub, TotalesCategoriasStub] } });
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService); login();
    // El harness navega manualmente; iniciar la escucha que el bootstrap de la app
    // instala para responder a Atrás/Adelante del historial.
    TestBed.inject(Router).setUpLocationChangeListener();
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); vi.restoreAllMocks(); });
  function login(id = 'a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  async function mount(url = january) {
    await harness.navigateByUrl(url);
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'a@example.com' });
    http.expectOne('/api/capital').flush('{"capitalTotalArs":110000}'); harness.detectChanges();
  }
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function section(): HTMLElement { return root().querySelector('.resumen')!; }
  function quote() { return http.expectOne(r => r.url === '/api/resumen'); }
  function respond(req: TestRequest, income = '150000', expense = '40000', result = '110000', count = 3) {
    req.flush(`{"fechaDesde":"${req.request.params.get('fechaDesde')}","fechaHasta":"${req.request.params.get('fechaHasta')}","ingresosArs":${income},"egresosArs":${expense},"resultadoArs":${result},"totalMovimientos":${count}}`);
    harness.detectChanges();
  }
  function field(id: string): HTMLInputElement { return root().querySelector(`#resumen-${id}`)!; }
  function input(id: string, value: string) { const el = field(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); harness.detectChanges(); }
  async function apply(from: string, to: string) {
    input('desde', from); input('hasta', to);
    section().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await harness.fixture.whenStable(); harness.detectChanges();
  }
  function shared() { return harness.routeDebugElement!.injector.get(PeriodoService); }
  function retry() { Array.from(section().querySelectorAll('button')).find(b => b.textContent!.trim() === 'Reintentar resumen')!.click(); harness.detectChanges(); }
  function write(method: string) {
    const movements = TestBed.inject(MovimientosService);
    const body = { type: 1 as const, categoryId: 'c1', importeOriginal: '10', moneda: 1 as const, fecha: '2000-01-01', descripcion: '' };
    if (method === 'POST') movements.crear(body).subscribe({ error: () => undefined });
    else if (method === 'PUT') movements.actualizar('m1', body).subscribe({ error: () => undefined });
    else movements.eliminar('m1').subscribe({ error: () => undefined });
    return http.expectOne(method === 'POST' ? '/api/movimientos' : '/api/movimientos/m1');
  }

  it('sin parámetros usa el mes actual de Buenos Aires y comparte el período', async () => {
    await mount('/panel'); const req = quote();
    expect(field('desde').value).toBe('2026-12-01'); expect(field('hasta').value).toBe('2026-12-31');
    expect(req.request.params.get('fechaDesde')).toBe('2026-12-01'); expect(req.request.params.get('fechaHasta')).toBe('2026-12-31');
    expect(shared().periodo()).toEqual({ fechaDesde: '2026-12-01', fechaHasta: '2026-12-31' }); respond(req);
  });
  it('precarga URL, muestra carga accesible y consulta con JWT sin otros filtros', async () => {
    await mount(january + '&type=2&categoryId=otra&pagina=9'); const req = quote();
    expect(field('desde').value).toBe('2000-01-01'); expect(field('hasta').value).toBe('2000-01-31');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); expect(req.request.params.keys().sort()).toEqual(['fechaDesde', 'fechaHasta']);
    expect(section().getAttribute('aria-busy')).toBe('true'); expect(section().textContent).toContain('Consultando resumen');
    expect(section().querySelector('.totales')).toBeNull(); respond(req);
  });
  it.each([
    ['150000', '40000', '110000', '110.000,00'], ['50', '50', '0', '0,00'],
    ['0.01', '19999999999999999.99', '-19999999999999999.98', '-19.999.999.999.999.999,98'],
  ])('muestra ingresos %s, egresos %s y resultado %s exactos', async (income, expense, result, formatted) => {
    await mount(); respond(quote(), income, expense, result);
    const cards = section().querySelectorAll('article');
    expect(Array.from(cards).map(card => card.querySelector('h3')!.textContent)).toEqual(['Ingresos', 'Egresos', 'Resultado']);
    expect(cards[2].textContent).toContain(`ARS ${formatted}`); expect(cards[0].textContent).toContain('ARS'); expect(cards[1].textContent).toContain('ARS');
    expect(section().querySelector('.totales')!.getAttribute('aria-live')).toBe('polite');
    expect(section().textContent).toContain('no representa el capital global');
  });
  it('período vacío muestra tres ceros y mensaje informativo', async () => {
    await mount(); respond(quote(), '0', '0', '0', 0);
    expect(Array.from(section().querySelectorAll('article p')).map(p => p.textContent)).toEqual(['ARS 0,00', 'ARS 0,00', 'ARS 0,00']);
    expect(section().textContent).toContain('No registraste movimientos en este período');
  });
  it('aplicar rango actualiza URL, reinicia página, conserva otros filtros y comparte fechas sin consultar capital', async () => {
    await mount(january + '&pagina=9&type=2'); respond(quote());
    await apply('2000-02-01', '2000-02-29'); const req = quote();
    const query = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams;
    expect(query).toMatchObject({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-29', pagina: '1', type: '2' });
    expect(req.request.params.get('fechaDesde')).toBe('2000-02-01'); expect(shared().periodo()).toEqual({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-29' });
    http.expectNone('/api/capital'); expect(root().querySelector('.importe')!.textContent).toBe('ARS 110.000,00');
    const link = root().querySelector('a[href^="/movimientos?"]')!;
    expect(link.getAttribute('href')).toContain('fechaDesde=2000-02-01'); expect(link.getAttribute('href')).toContain('fechaHasta=2000-02-29'); respond(req, '0', '0', '0', 0);
  });
  it.each([['2000-02-01', '2000-01-31'], ['', '2000-01-31']])('no aplica un formulario inválido: %s / %s', async (from, to) => {
    await mount(); respond(quote()); const before = TestBed.inject(Router).url;
    await apply(from, to); http.expectNone(r => r.url === '/api/resumen'); expect(TestBed.inject(Router).url).toBe(before);
    expect(section().querySelector('#error-periodo')).not.toBeNull(); expect(field('desde').getAttribute('aria-invalid')).toBe('true');
    expect(shared().periodo()).toEqual({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' });
  });
  it.each([
    '/panel?fechaDesde=texto&fechaHasta=2000-01-31', '/panel?fechaDesde=&fechaHasta=2000-01-31',
    '/panel?fechaDesde=2000-02-01&fechaHasta=2000-01-31',
  ])('URL inválida no consulta y limpia el período compartido: %s', async url => {
    await mount(url); http.expectNone(r => r.url === '/api/resumen'); expect(shared().periodo()).toBeNull();
    expect(section().querySelector('#error-periodo')).not.toBeNull(); expect(section().querySelector('.totales')).toBeNull();
  });
  it('Atrás restaura URL, controles, período compartido y consulta anterior', async () => {
    await mount(); respond(quote()); await apply('2000-02-01', '2000-02-29'); respond(quote(), '0', '0', '0', 0);
    const navigated = firstValueFrom(TestBed.inject(Router).events.pipe(filter(event => event instanceof NavigationEnd), take(1)));
    TestBed.inject(Location).back(); await navigated; await harness.fixture.whenStable(); harness.detectChanges();
    expect(field('desde').value).toBe('2000-01-01'); expect(field('hasta').value).toBe('2000-01-31');
    expect(shared().periodo()).toEqual({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' }); respond(quote()); http.expectNone('/api/capital');
  });
  it('cambiar período cancela la consulta anterior y oculta sus totales', async () => {
    await mount(); const pending = quote(); await apply('2099-01-01', '2099-01-31');
    expect(pending.cancelled).toBe(true); expect(section().querySelector('.totales')).toBeNull(); respond(quote(), '0', '0', '0', 0);
  });
  it.each([400, 500, 0])('error %s no muestra totales viejos ni ceros y permite reintentar el rango aplicado', async status => {
    await mount(); respond(quote()); await apply('2000-02-01', '2000-02-29'); const req = quote();
    if (status === 0) req.error(new ProgressEvent('error')); else req.flush('{"detail":"datos internos privados"}', { status, statusText: 'Error' });
    harness.detectChanges(); expect(section().querySelector('.totales')).toBeNull(); expect(section().querySelector('[role="alert"]')).not.toBeNull();
    expect(section().textContent).not.toContain('datos internos'); expect(section().textContent).not.toContain('No registraste');
    retry(); const next = quote(); expect(next.request.params.get('fechaDesde')).toBe('2000-02-01'); respond(next);
  });
  it.each(['POST', 'PUT', 'DELETE'])('confirmar %s actualiza resumen y capital conservando período', async method => {
    await mount(); respond(quote()); const req = write(method); harness.detectChanges(); http.expectNone(r => r.url === '/api/resumen');
    if (method === 'DELETE') req.flush(null); else req.flush('{"id":"m1"}'); harness.detectChanges();
    const next = quote(); expect(next.request.params.get('fechaDesde')).toBe('2000-01-01');
    respond(next, '150000', '39000', '111000'); http.expectOne('/api/capital').flush('{"capitalTotalArs":111000}'); harness.detectChanges();
    expect(section().querySelectorAll('article')[2].textContent).toContain('111.000,00'); expect(root().querySelector('.importe')!.textContent).toBe('ARS 111.000,00');
  });
  it('una escritura fallida no recarga ni reemplaza el resumen', async () => {
    await mount(); respond(quote()); write('PUT').flush('{}', { status: 500, statusText: 'Error' }); harness.detectChanges();
    http.expectNone(r => r.url === '/api/resumen'); http.expectNone('/api/capital'); expect(section().textContent).toContain('110.000,00');
  });
  it('cambiar de cuenta cancela consultas anteriores y no mezcla los totales', async () => {
    await mount(); const pending = quote(); login('b'); harness.detectChanges();
    expect(pending.cancelled).toBe(true); expect(section().querySelector('.totales')).toBeNull();
    const current = quote(); expect(current.request.headers.get('Authorization')).toBe('Bearer token-b');
    respond(current, '0', '777', '-777', 1); http.expectOne('/api/capital').flush('{"capitalTotalArs":-777}'); harness.detectChanges();
    expect(section().querySelectorAll('article')[2].textContent).toContain('-777,00');
  });
  it('un 401 cierra sesión y elimina los datos de resumen', async () => {
    await mount(); quote().flush('{}', { status: 401, statusText: 'Unauthorized' });
    await harness.fixture.whenStable(); harness.detectChanges();
    expect(auth.usuario()).toBeNull(); expect(root().querySelector('.resumen')).toBeNull(); expect(TestBed.inject(Router).url).toContain('/iniciar-sesion');
  });
  it('actualizar perfil con mismo token no recarga resumen', async () => {
    await mount(); respond(quote()); auth.obtenerPerfil().subscribe();
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'nuevo@example.com' }); harness.detectChanges();
    http.expectNone(r => r.url === '/api/resumen'); expect(section().textContent).toContain('110.000,00');
  });
  it('salir del panel cancela resumen pendiente', async () => {
    await mount(); const pending = quote(); await harness.navigateByUrl('/categorias');
    http.expectOne('/api/categorias').flush([]);
    expect(pending.cancelled).toBe(true);
  });
});
