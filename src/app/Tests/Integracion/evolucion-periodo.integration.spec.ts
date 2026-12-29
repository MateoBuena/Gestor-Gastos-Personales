import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { Panel } from '../../Paginas/panel/panel';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ChartConfiguration } from 'chart.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EvolucionPeriodo } from '../../Componentes/evolucion-periodo/evolucion-periodo';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { PeriodoService } from '../../Services/periodo.service';

// El componente y la configuración son reales; se sustituye solo el dibujo en canvas.
const drawing = vi.hoisted(() => ({ create: vi.fn(), destroy: vi.fn(), fail: false }));
vi.mock('chart.js/auto', () => ({ default: class {
  constructor(canvas: HTMLCanvasElement, config: unknown) {
    drawing.create(canvas, config);
    if (drawing.fail) throw new Error('Canvas no disponible');
  }
  destroy() { drawing.destroy(); }
} }));

// HU13: conservar los casos de evolución sin incorporar otro gráfico a su fixture.
@Component({ selector: 'app-totales-categorias', standalone: true, template: '' })
class TotalesCategoriasStub {}

describe('HU-12: gráfico, tabla, sesión y servicios reales con dibujo controlado', () => {
  let fixture: ComponentFixture<EvolucionPeriodo> | undefined;
  let http: HttpTestingController; let auth: AuthService; let period: PeriodoService;
  const initial = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-03' };
  beforeEach(async () => {
    drawing.create.mockClear(); drawing.destroy.mockClear(); drawing.fail = false; fixture = undefined;
    await TestBed.configureTestingModule({ imports: [EvolucionPeriodo], providers: [
      provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes), PeriodoService,
    ] }).compileComponents();
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService); period = TestBed.inject(PeriodoService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true); login();
  });
  afterEach(() => { fixture?.destroy(); http.verify(); vi.restoreAllMocks(); });
  function login(id = 'a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  function mount(hasPeriod = true) {
    if (hasPeriod) period.establecer(initial);
    fixture = TestBed.createComponent(EvolucionPeriodo); fixture.detectChanges();
  }
  function root(): HTMLElement { return fixture!.nativeElement; }
  function request() { return http.expectOne(r => r.url === '/api/evolucion'); }
  function response(req: TestRequest, empty = false, large = false) {
    const income = empty ? '0' : large ? '19999999999999999.98' : '120';
    req.flush(`{"fechaDesde":"${req.request.params.get('fechaDesde')}","fechaHasta":"${req.request.params.get('fechaHasta')}","puntos":[{"fecha":"2000-01-01","ingresosArs":${income},"egresosArs":${empty ? 0 : 10}},{"fecha":"2000-01-02","ingresosArs":0,"egresosArs":0},{"fecha":"2000-01-03","ingresosArs":0,"egresosArs":${empty ? 0 : 5}}],"totalMovimientos":${empty ? 0 : 3}}`);
  }
  async function settled() {
    fixture!.detectChanges(); await fixture!.whenStable(); await vi.dynamicImportSettled(); fixture!.detectChanges(); await fixture!.whenStable();
  }
  function toggle() { root().querySelector<HTMLButtonElement>('button[aria-controls="tabla-evolucion"]')!.click(); fixture!.detectChanges(); }
  function retry() { Array.from(root().querySelectorAll('button')).find(button => button.textContent!.trim() === 'Reintentar evolución')!.click(); fixture!.detectChanges(); }
  function write(method: string) {
    const service = TestBed.inject(MovimientosService);
    const body = { type: 1 as const, categoryId: 'c1', importeOriginal: '10', moneda: 1 as const, fecha: '2000-01-01', descripcion: '' };
    if (method === 'POST') service.crear(body).subscribe({ error: () => undefined });
    else if (method === 'PUT') service.actualizar('m1', body).subscribe({ error: () => undefined });
    else service.eliminar('m1').subscribe({ error: () => undefined });
    return http.expectOne(method === 'POST' ? '/api/movimientos' : '/api/movimientos/m1');
  }

  it('sin período no consulta ni dibuja un gráfico ficticio', async () => {
    mount(false); await settled(); http.expectNone(r => r.url === '/api/evolucion');
    expect(root().textContent).toContain('Seleccioná un período válido'); expect(drawing.create).not.toHaveBeenCalled();
  });
  it('sin sesión no consulta aunque haya período', async () => {
    auth.cerrarSesion(); mount(); await settled(); http.expectNone(r => r.url === '/api/evolucion'); expect(drawing.create).not.toHaveBeenCalled();
  });
  it('muestra carga accesible y envía el período compartido y JWT', async () => {
    mount(); const req = request();
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); expect(req.request.params.get('fechaDesde')).toBe(initial.fechaDesde);
    expect(req.request.params.get('fechaHasta')).toBe(initial.fechaHasta); expect(root().querySelector('section')!.getAttribute('aria-busy')).toBe('true');
    expect(root().textContent).toContain('Cargando evolución'); expect(root().querySelector('canvas')).toBeNull(); response(req); await settled();
  });
  it('crea dos series y ofrece una tabla accesible con fechas civiles, ceros e importes exactos', async () => {
    mount(); response(request(), false, true); await settled();
    expect(drawing.create).toHaveBeenCalledOnce(); const config = drawing.create.mock.calls[0][1] as ChartConfiguration<'line', number[], string>;
    expect(config.data.datasets.map(series => series.label)).toEqual(['Ingresos', 'Egresos']); expect(config.data.labels).toEqual(['01/01/2000', '02/01/2000', '03/01/2000']);
    expect(root().querySelector('canvas')!.getAttribute('aria-label')).toContain('línea discontinua'); expect(root().querySelector('table')).toBeNull();
    toggle(); expect(root().querySelector('button[aria-controls]')!.getAttribute('aria-expanded')).toBe('true');
    const rows = root().querySelectorAll('tbody tr'); expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('01/01/2000'); expect(rows[0].textContent).toContain('ARS 19.999.999.999.999.999,98'); expect(rows[1].textContent).toContain('ARS 0,00');
    expect(root().querySelector('caption')!.textContent).toContain('Ingresos y egresos diarios en ARS');
    toggle(); expect(root().querySelector('table')).toBeNull(); expect(drawing.create).toHaveBeenCalledOnce();
  });
  it('período vacío mantiene sus días en cero e informa ausencia de actividad', async () => {
    mount(); response(request(), true); await settled();
    expect(root().textContent).toContain('No registraste movimientos en este período'); toggle();
    expect(root().querySelectorAll('tbody td')).toHaveLength(6);
    expect(Array.from(root().querySelectorAll('tbody td')).every(cell => cell.textContent === 'ARS 0,00')).toBe(true);
    const config = drawing.create.mock.calls[0][1] as ChartConfiguration<'line', number[], string>;
    expect(config.data.datasets.map(series => series.data)).toEqual([[0, 0, 0], [0, 0, 0]]);
  });
  it('cambiar período destruye gráfico anterior y dibuja el nuevo al recibir respuesta', async () => {
    mount(); response(request()); await settled();
    period.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-03' }); await settled();
    expect(drawing.destroy).toHaveBeenCalledOnce(); expect(root().querySelector('canvas')).toBeNull(); const next = request();
    expect(next.request.params.get('fechaDesde')).toBe('2000-02-01'); response(next); await settled(); expect(drawing.create).toHaveBeenCalledTimes(2);
  });
  it('período idéntico y perfil con mismo token no duplican consultas ni gráficos', async () => {
    mount(); response(request()); await settled(); period.establecer({ ...initial });
    auth.obtenerPerfil().subscribe(); http.expectOne('/api/auth/me').flush({ id: 'a', email: 'nuevo@example.com' }); await settled();
    http.expectNone(r => r.url === '/api/evolucion'); expect(drawing.create).toHaveBeenCalledOnce();
  });
  it('cambiar período cancela una solicitud pendiente y limpiar el período cancela la siguiente', async () => {
    mount(); const old = request(); period.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-03' }); await settled();
    expect(old.cancelled).toBe(true); const next = request(); period.limpiar(); await settled();
    expect(next.cancelled).toBe(true); expect(drawing.create).not.toHaveBeenCalled();
  });
  it.each([400, 500, 0])('error %s no presenta ceros falsos ni datos anteriores y admite reintento', async status => {
    mount(); response(request()); await settled(); period.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-03' }); await settled();
    const req = request(); if (status === 0) req.error(new ProgressEvent('error')); else req.flush('{"detail":"datos privados"}', { status, statusText: 'Error' }); await settled();
    expect(root().querySelector('canvas')).toBeNull(); expect(root().querySelector('table')).toBeNull(); expect(root().querySelector('[role="alert"]')).not.toBeNull();
    expect(root().textContent).not.toContain('datos privados'); expect(root().textContent).not.toContain('No registraste'); retry(); const next = request();
    expect(next.request.params.get('fechaDesde')).toBe('2000-02-01'); response(next); await settled(); expect(root().querySelector('canvas')).not.toBeNull();
  });
  it.each(['POST', 'PUT', 'DELETE'])('confirmar %s recarga evolución y reemplaza el gráfico', async method => {
    mount(); response(request()); await settled(); const req = write(method); await settled(); http.expectNone(r => r.url === '/api/evolucion');
    if (method === 'DELETE') req.flush(null); else req.flush('{"id":"m1"}'); await settled();
    expect(drawing.destroy).toHaveBeenCalledOnce(); response(request()); await settled(); expect(drawing.create).toHaveBeenCalledTimes(2);
  });
  it('una escritura fallida conserva gráfico sin recargar', async () => {
    mount(); response(request()); await settled(); write('PUT').flush('{}', { status: 500, statusText: 'Error' }); await settled();
    http.expectNone(r => r.url === '/api/evolucion'); expect(drawing.create).toHaveBeenCalledOnce(); expect(drawing.destroy).not.toHaveBeenCalled();
  });
  it('cambio de cuenta cancela lectura y usa JWT de la nueva sesión', async () => {
    mount(); const old = request(); login('b'); await settled(); expect(old.cancelled).toBe(true);
    const current = request(); expect(current.request.headers.get('Authorization')).toBe('Bearer token-b'); response(current, true); await settled();
  });
  it('cerrar sesión elimina gráfico y datos privados', async () => {
    mount(); response(request()); await settled(); toggle(); auth.cerrarSesion(); await settled();
    expect(root().querySelector('canvas')).toBeNull(); expect(root().querySelector('table')).toBeNull(); expect(drawing.destroy).toHaveBeenCalledOnce();
    http.expectNone(r => r.url === '/api/evolucion');
  });
  it('un 401 limpia sesión sin presentar período vacío', async () => {
    mount(); request().flush('{}', { status: 401, statusText: 'Unauthorized' }); await settled();
    expect(auth.usuario()).toBeNull(); expect(root().querySelector('canvas')).toBeNull(); expect(root().textContent).not.toContain('No registraste');
  });
  it('fallo del canvas informa error, mantiene tabla exacta y permite reintentar', async () => {
    drawing.fail = true; mount(); response(request()); await settled();
    expect(root().textContent).toContain('No se pudo mostrar el gráfico'); toggle(); expect(root().querySelectorAll('tbody tr')).toHaveLength(3);
    drawing.fail = false; retry(); response(request()); await settled(); expect(root().querySelector('[role="alert"]')).toBeNull(); expect(drawing.create).toHaveBeenCalledTimes(2);
  });
  it('destruir el componente cancela la petición pendiente', () => {
    mount(); const pending = request(); fixture!.destroy(); fixture = undefined; expect(pending.cancelled).toBe(true);
  });
  it('destruir un gráfico ya creado libera su instancia', async () => {
    mount(); response(request()); await settled(); fixture!.destroy(); fixture = undefined; expect(drawing.destroy).toHaveBeenCalledOnce();
  });
});

describe('HU-12: panel completo con selector, resumen, capital y gráfico', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController;
  const url = '/panel?fechaDesde=2000-01-01&fechaHasta=2000-01-03';
  beforeEach(async () => {
    drawing.create.mockClear(); drawing.destroy.mockClear(); drawing.fail = false;
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] })
      .overrideComponent(Panel, { remove: { imports: [TotalesCategorias] }, add: { imports: [TotalesCategoriasStub] } });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    harness = await RouterTestingHarness.create(); await harness.navigateByUrl(url);
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'a@example.com' });
    http.expectOne('/api/capital').flush('{"capitalTotalArs":110000}'); harness.detectChanges();
  });
  afterEach(() => http.verify());
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function req(path: string) { return http.expectOne(r => r.url === path); }
  function fillSummary(request: TestRequest, income = 120, expense = 10) {
    request.flush(JSON.stringify({ fechaDesde: request.request.params.get('fechaDesde'), fechaHasta: request.request.params.get('fechaHasta'), ingresosArs: income, egresosArs: expense, resultadoArs: income - expense, totalMovimientos: 3 }));
  }
  function fillEvolution(request: TestRequest, income = 120, expense = 10) {
    const from = request.request.params.get('fechaDesde')!; const to = request.request.params.get('fechaHasta')!;
    const points = []; let date = from;
    while (date <= to) {
      points.push({ fecha: date, ingresosArs: date === from ? income : 0, egresosArs: date === from ? expense : 0 });
      const next = new Date(`${date}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1); date = next.toISOString().slice(0, 10);
    }
    request.flush(JSON.stringify({ fechaDesde: from, fechaHasta: to, puntos: points, totalMovimientos: 3 }));
  }
  async function render() { harness.detectChanges(); await harness.fixture.whenStable(); await vi.dynamicImportSettled(); harness.detectChanges(); }

  it('el selector comparte fechas entre resumen/gráfico y no consulta ni cambia capital', async () => {
    const summary = req('/api/resumen'); const evolution = req('/api/evolucion');
    expect(evolution.request.params.toString()).toBe(summary.request.params.toString());
    fillSummary(summary); fillEvolution(evolution); await render();
    expect(drawing.create).toHaveBeenCalledOnce();
    for (const [id, value] of [['desde', '2000-02-01'], ['hasta', '2000-02-02']]) {
      const input = root().querySelector<HTMLInputElement>(`#resumen-${id}`)!; input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    root().querySelector('.resumen form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await harness.fixture.whenStable(); harness.detectChanges();
    const nextSummary = req('/api/resumen'); const nextEvolution = req('/api/evolucion');
    expect(nextEvolution.request.params.toString()).toBe(nextSummary.request.params.toString()); expect(nextEvolution.request.params.get('fechaDesde')).toBe('2000-02-01');
    http.expectNone('/api/capital'); expect(root().querySelector('.importe')!.textContent).toBe('ARS 110.000,00');
    expect(drawing.destroy).toHaveBeenCalledOnce(); fillSummary(nextSummary, 50, 5); fillEvolution(nextEvolution, 50, 5); await render();
    const chart = drawing.create.mock.calls[1][1] as ChartConfiguration<'line', number[], string>;
    expect(chart.data.labels).toEqual(['01/02/2000', '02/02/2000']); expect(chart.data.datasets[0].data).toEqual([50, 0]);
    expect(root().querySelector('.resumen .totales')!.textContent).toContain('ARS 45,00');
  });
  it('invalidar el rango de URL cancela gráfico pendiente y limpia período compartido sin consultas nuevas', async () => {
    fillSummary(req('/api/resumen')); const pending = req('/api/evolucion');
    await harness.navigateByUrl('/panel?fechaDesde=2000-02-01&fechaHasta=2000-01-01'); await render();
    expect(pending.cancelled).toBe(true); expect(harness.routeDebugElement!.injector.get(PeriodoService).periodo()).toBeNull();
    http.expectNone(r => r.url === '/api/evolucion' || r.url === '/api/resumen' || r.url === '/api/capital');
    expect(root().querySelector('.evolucion')!.textContent).toContain('Seleccioná un período válido'); expect(drawing.create).not.toHaveBeenCalled();
  });
  it.each(['POST', 'PUT', 'DELETE'])('confirmar %s actualiza gráfico y tarjetas con el mismo período', async method => {
    fillSummary(req('/api/resumen')); fillEvolution(req('/api/evolucion')); await render();
    const movements = TestBed.inject(MovimientosService);
    const body = { type: 1 as const, categoryId: 'c1', importeOriginal: '10', moneda: 1 as const, fecha: '2000-01-01', descripcion: '' };
    if (method === 'POST') movements.crear(body).subscribe(); else if (method === 'PUT') movements.actualizar('m1', body).subscribe(); else movements.eliminar('m1').subscribe();
    const mutation = http.expectOne(method === 'POST' ? '/api/movimientos' : '/api/movimientos/m1');
    if (method === 'DELETE') mutation.flush(null); else mutation.flush('{"id":"m1"}'); harness.detectChanges();
    const summary = req('/api/resumen'); const evolution = req('/api/evolucion');
    expect(evolution.request.params.toString()).toBe(summary.request.params.toString()); expect(evolution.request.params.get('fechaDesde')).toBe('2000-01-01');
    fillSummary(summary, 150, 39); fillEvolution(evolution, 150, 39); req('/api/capital').flush('{"capitalTotalArs":111}'); await render();
    expect(drawing.create).toHaveBeenCalledTimes(2); expect(drawing.destroy).toHaveBeenCalledOnce();
    const chart = drawing.create.mock.calls[1][1] as ChartConfiguration<'line', number[], string>;
    expect(chart.data.datasets[0].data).toEqual([150, 0, 0]); expect(chart.data.datasets[1].data).toEqual([39, 0, 0]);
    expect(root().querySelector('.resumen .totales')!.textContent).toContain('ARS 111,00'); expect(root().querySelector('.importe')!.textContent).toBe('ARS 111,00');
  });
});
