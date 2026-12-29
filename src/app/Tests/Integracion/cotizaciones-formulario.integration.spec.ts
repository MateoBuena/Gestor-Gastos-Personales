import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { RegistroMovimiento } from '../../Paginas/registro-movimiento/registro-movimiento';
import { MovimientosService } from '../../Services/movimientos.service';

describe('HU-09: integración de estimaciones, formulario y guardado', () => {
  let fixture: ComponentFixture<RegistroMovimiento>; let http: HttpTestingController;
  const quote = (currency = 2, amount = 1.23, sale = 1000) => JSON.stringify({ importeOriginal: amount, moneda: currency, importeArs: amount * sale, cotizacionAplicada: sale, fechaActualizacionFuenteUtc: '2020-01-01T12:00:00Z', convertidoEnUtc: '2026-12-18T12:00:00Z', esEstimacion: true });
  const saved = JSON.stringify({ id: 'm1', type: 2, categoryId: 'egreso', categoryName: 'Alimentación', fecha: '2000-01-01', descripcion: null, importeOriginal: 1.23, moneda: 2, importeArs: 1845, cotizacionAplicada: 1500, fechaActualizacionFuenteUtc: '2020-01-01T12:00:00Z', convertidoEnUtc: '2026-12-18T12:00:00Z', createdAtUtc: '2026-12-18T12:00:00Z', updatedAtUtc: '2026-12-18T12:00:00Z' });
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RegistroMovimiento], providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController); vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    fixture = TestBed.createComponent(RegistroMovimiento); fixture.detectChanges();
    http.expectOne('/api/categorias').flush([{ id: 'egreso', name: 'Alimentación', type: 2, isArchived: false }]); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); TestBed.resetTestingModule(); vi.restoreAllMocks(); });
  function root(): HTMLElement { return fixture.nativeElement; }
  function input(id: string, value: string) { const field = root().querySelector(`#${id}`) as HTMLInputElement; field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges(); }
  function currency(index: number) { const select = root().querySelector('#moneda') as HTMLSelectElement; select.selectedIndex = index; select.dispatchEvent(new Event('change', { bubbles: true })); fixture.detectChanges(); }
  function fill() {
    input('importe', '1,23'); input('fecha', '2000-01-01'); const select = root().querySelector('#categoria') as HTMLSelectElement; select.value = 'egreso'; select.dispatchEvent(new Event('change', { bubbles: true })); fixture.detectChanges();
  }
  function save(): HTMLButtonElement { return root().querySelector('button[type="submit"]')!; }
  function submit() { root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); fixture.detectChanges(); }
  function estimate() { return http.expectOne(r => r.url === '/api/cotizaciones'); }
  function retry() { Array.from(root().querySelectorAll('button')).find(b => b.textContent?.trim() === 'Reintentar cotización')!.click(); fixture.detectChanges(); }

  it('ofrece las tres modalidades y ARS no requiere una petición de cotización', () => {
    fill(); expect(root().querySelector('#moneda')!.textContent).toContain('ARS'); expect(root().querySelector('#moneda')!.textContent).toContain('USD — oficial'); expect(root().querySelector('#moneda')!.textContent).toContain('USD — blue');
    http.expectNone(r => r.url === '/api/cotizaciones'); expect(save().disabled).toBe(false);
  });
  it('aplica debounce de 350 ms y envía el importe final con JWT', async () => {
    vi.useFakeTimers(); fill(); currency(1); input('importe', '2'); await vi.advanceTimersByTimeAsync(349); http.expectNone(r => r.url === '/api/cotizaciones');
    input('importe', '1,23'); await vi.advanceTimersByTimeAsync(349); http.expectNone(r => r.url === '/api/cotizaciones'); await vi.advanceTimersByTimeAsync(1);
    const req = estimate(); expect(req.request.params.get('importeOriginal')).toBe('1.23'); expect(req.request.params.get('moneda')).toBe('2'); expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); req.flush(quote());
  });
  it('muestra fuente antigua y cotización como estimación, y confirma los valores definitivos nuevos', async () => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); estimate().flush(quote()); fixture.detectChanges();
    expect(root().querySelector('.conversion')!.textContent).toContain('Estimación: ARS 1.230,00'); expect(root().textContent).toContain('1/1/20, 9:00:00'); expect(root().textContent).toContain('provisional');
    submit(); const req = http.expectOne('/api/movimientos'); expect(req.request.method).toBe('POST');
    const body = JSON.parse(req.request.body); expect(body.importeArs).toBeUndefined(); expect(body.cotizacionAplicada).toBeUndefined(); expect(body.fecha).toBe('2000-01-01');
    req.flush(saved); fixture.detectChanges(); expect(root().querySelector('.confirmacion')!.textContent).toContain('Importe definitivo en pesos: ARS 1.845,00');
    expect(root().querySelector('.confirmacion')!.textContent).toContain('1.500,00'); expect(root().querySelector('.confirmacion')!.textContent).toContain('1/1/20, 9:00:00');
  });
  it('cambiar modalidad cancela la solicitud pendiente y descarta la estimación anterior inmediatamente', async () => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); const pending = estimate(); currency(2); expect(pending.cancelled).toBe(true); expect(save().disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(350); const current = estimate(); expect(current.request.params.get('moneda')).toBe('3'); current.flush(quote(3)); fixture.detectChanges();
    expect(root().querySelector('.conversion')!.textContent).toContain('Estimación'); currency(1); expect(root().querySelector('.conversion')!.textContent).not.toContain('Estimación:'); expect(save().disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(350); estimate().flush(quote());
  });
  it.each([400, 503, 500])('HTTP %s elimina la estimación previa, conserva el formulario y permite reintentar', async status => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); estimate().flush(quote()); fixture.detectChanges();
    input('importe', '2'); expect(root().querySelector('.conversion')!.textContent).not.toContain('Estimación:'); await vi.advanceTimersByTimeAsync(350);
    estimate().flush('{"detail":"información interna del proveedor"}', { status, statusText: 'Error' }); fixture.detectChanges();
    expect(save().disabled).toBe(true); expect((root().querySelector('#importe') as HTMLInputElement).value).toBe('2'); expect(root().textContent).not.toContain('información interna');
    retry(); await vi.advanceTimersByTimeAsync(350); estimate().flush(quote(2, 2)); fixture.detectChanges(); expect(save().disabled).toBe(false);
  });
  it('un fallo de red de cotización admite reintento sin perder datos', async () => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); estimate().error(new ProgressEvent('error')); fixture.detectChanges();
    expect(save().disabled).toBe(true); retry(); await vi.advanceTimersByTimeAsync(350); estimate().flush(quote()); fixture.detectChanges(); expect(save().disabled).toBe(false);
  });
  it.each(['flag', 'moneda', 'importe', 'sin-cotizacion'])('rechaza una respuesta de estimación inconsistente: %s', async kind => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); const body = JSON.parse(quote());
    if (kind === 'flag') body.esEstimacion = false; if (kind === 'moneda') body.moneda = 3; if (kind === 'importe') body.importeOriginal = 100; if (kind === 'sin-cotizacion') body.cotizacionAplicada = null;
    estimate().flush(JSON.stringify(body)); fixture.detectChanges(); expect(save().disabled).toBe(true); expect(root().querySelector('.conversion')!.textContent).not.toContain('Estimación:');
  });
  it('volver a ARS cancela el proveedor y permite guardar sin él', async () => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); const pending = estimate(); currency(0); expect(pending.cancelled).toBe(true); expect(save().disabled).toBe(false);
    submit(); http.expectOne('/api/movimientos').flush(JSON.stringify({ ...JSON.parse(saved), moneda: 1, importeArs: 1.23, cotizacionAplicada: null, fechaActualizacionFuenteUtc: null, convertidoEnUtc: null })); fixture.detectChanges();
    expect(root().querySelector('.confirmacion')!.textContent).toContain('1,23'); http.expectNone(r => r.url === '/api/cotizaciones');
  });
  it('un 503 al guardar no reutiliza la estimación anterior y obliga a consultar otra', async () => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); estimate().flush(quote()); fixture.detectChanges(); submit();
    http.expectOne('/api/movimientos').flush('{}', { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
    expect((root().querySelector('#importe') as HTMLInputElement).value).toBe('1,23'); expect(save().disabled).toBe(true); expect(TestBed.inject(MovimientosService).cambios()).toBe(0);
    retry(); await vi.advanceTimersByTimeAsync(350); estimate().flush(quote(2, 1.23, 1500)); fixture.detectChanges(); expect(save().disabled).toBe(false);
  });
  it('destruir la página cancela la cotización pendiente', async () => {
    vi.useFakeTimers(); fill(); currency(1); await vi.advanceTimersByTimeAsync(350); const pending = estimate(); fixture.destroy(); expect(pending.cancelled).toBe(true);
  });
});
