import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { MovimientosService } from '../../Services/movimientos.service';
import { RegistroMovimiento } from '../../Paginas/registro-movimiento/registro-movimiento';

describe('HU-04: integración del formulario de ingresos y egresos', () => {
  let fixture: ComponentFixture<RegistroMovimiento>;
  let http: HttpTestingController;
  const categories = [
    { id: 'ingreso', name: 'Sueldo', type: 1, isArchived: false },
    { id: 'egreso', name: 'Alimentación', type: 2, isArchived: false },
    { id: 'archivada', name: 'Archivada', type: 2, isArchived: true },
  ];
  const saved = (moneda = 1) => JSON.stringify({ id: 'm1', type: 2, categoryId: 'egreso', categoryName: 'Alimentación', fecha: '2000-01-01', descripcion: null,
    importeOriginal: 100.25, moneda, importeArs: moneda === 1 ? 100.25 : 150375,
    cotizacionAplicada: moneda === 1 ? null : 1500, fechaActualizacionFuenteUtc: moneda === 1 ? null : '2026-12-10T12:00:00Z',
    convertidoEnUtc: moneda === 1 ? null : '2026-12-16T12:00:00Z', createdAtUtc: '2026-12-16T12:00:00Z', updatedAtUtc: '2026-12-16T12:00:00Z' });
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RegistroMovimiento], providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    fixture = TestBed.createComponent(RegistroMovimiento); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); TestBed.resetTestingModule(); vi.restoreAllMocks(); });
  function element<T extends HTMLElement>(id: string): T { return fixture.nativeElement.querySelector(`#${id}`); }
  function input(id: string, value: string) {
    const field = element<HTMLInputElement>(id); field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges();
  }
  function select(id: string, index: number) {
    const field = element<HTMLSelectElement>(id); field.selectedIndex = index; field.dispatchEvent(new Event('change', { bubbles: true })); fixture.detectChanges();
  }
  function load() { http.expectOne('/api/categorias').flush(categories); fixture.detectChanges(); }
  function fill() { input('importe', '100,25'); input('fecha', '2000-01-01'); select('categoria', 1); }
  function submit() { fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); fixture.detectChanges(); }
  function button(): HTMLButtonElement { return fixture.nativeElement.querySelector('button[type="submit"]'); }

  it('muestra carga y solo ofrece categorías activas del tipo elegido', () => {
    expect(fixture.nativeElement.textContent).toContain('Cargando categorías'); expect(button().disabled).toBe(true);
    load();
    expect(element<HTMLSelectElement>('categoria').textContent).toContain('Alimentación');
    expect(element<HTMLSelectElement>('categoria').textContent).not.toContain('Sueldo');
    expect(element<HTMLSelectElement>('categoria').textContent).not.toContain('Archivada');
    select('categoria', 1); select('tipo', 0);
    expect(element<HTMLSelectElement>('categoria').value).toBe('');
    expect(element<HTMLSelectElement>('categoria').textContent).toContain('Sueldo');
    expect(element<HTMLSelectElement>('moneda').options).toHaveLength(3);
  });
  it('no envía campos obligatorios vacíos y muestra mensajes accesibles', () => {
    load(); submit(); http.expectNone('/api/movimientos');
    expect(element('importe').getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('Seleccioná una categoría');
  });
  it.each(['0', '-1', '0.001', '10000000000000000'])('no envía el importe inválido %s', value => {
    load(); fill(); input('importe', value); submit(); http.expectNone('/api/movimientos'); expect(button().disabled).toBe(true);
  });
  it('rechaza fechas futuras antes de enviar', () => {
    load(); fill(); input('fecha', '2999-01-01'); submit(); http.expectNone('/api/movimientos');
    expect(fixture.nativeElement.textContent).toContain('fecha válida que no sea futura');
  });
  it('la descripción es opcional y guarda la fecha pasada sin conversión UTC', () => {
    load(); fill(); submit(); const req = http.expectOne('/api/movimientos');
    expect(JSON.parse(req.request.body)).toEqual({ type: 2, importeOriginal: 100.25, moneda: 1, categoryId: 'egreso', fecha: '2000-01-01', descripcion: null });
    http.expectNone(r => r.url === '/api/cotizaciones'); req.flush(saved()); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.confirmacion').textContent).toContain('ARS 100,25');
    expect(fixture.nativeElement.querySelector('.confirmacion').textContent).toContain('01/01/2000');
    expect(element<HTMLInputElement>('importe').value).toBe(''); expect(TestBed.inject(MovimientosService).cambios()).toBe(1);
  });
  it('bloquea controles y evita guardados duplicados mientras espera', () => {
    load(); fill(); input('descripcion', '  detalle  '); submit(); const req = http.expectOne('/api/movimientos');
    expect(JSON.parse(req.request.body).descripcion).toBe('detalle'); expect(element<HTMLInputElement>('importe').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('form').getAttribute('aria-busy')).toBe('true');
    submit(); http.expectNone('/api/movimientos'); req.flush(saved());
  });
  it('el primer ingreso se envía como un movimiento común y muestra la respuesta definitiva', () => {
    load(); select('tipo', 0); fill(); submit();
    const req = http.expectOne('/api/movimientos');
    expect(JSON.parse(req.request.body).type).toBe(1);
    expect(JSON.parse(req.request.body).categoryId).toBe('ingreso');
    req.flush(JSON.stringify({ ...JSON.parse(saved()), type: 1, categoryId: 'ingreso', categoryName: 'Sueldo' }));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('.confirmacion').textContent).toContain('Ingreso · Sueldo');
  });
  it.each([400, 500, 503])('conserva el formulario y permite corregir un HTTP %s al guardar', status => {
    load(); fill(); submit(); http.expectOne('/api/movimientos').flush('{}', { status, statusText: 'Error' }); fixture.detectChanges();
    expect(element<HTMLInputElement>('importe').value).toBe('100,25'); expect(element<HTMLInputElement>('fecha').value).toBe('2000-01-01');
    expect(element<HTMLSelectElement>('categoria').value).toBe('egreso'); expect(element<HTMLInputElement>('importe').disabled).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull(); expect(TestBed.inject(MovimientosService).cambios()).toBe(0);
  });
  it('un fallo de red informa que el guardado no se pudo confirmar', () => {
    load(); fill(); submit(); http.expectOne('/api/movimientos').error(new ProgressEvent('error')); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No se pudo confirmar si el movimiento se guardó');
    expect(element<HTMLInputElement>('importe').value).toBe('100,25');
  });
  it('informa fallo de categorías y permite volver a cargarlas', () => {
    http.expectOne('/api/categorias').flush({}, { status: 500, statusText: 'Error' }); fixture.detectChanges();
    expect(button().disabled).toBe(true);
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(b => b.textContent?.includes('Actualizar categorías'))!.click();
    http.expectOne('/api/categorias').flush(categories); fixture.detectChanges(); fill(); expect(button().disabled).toBe(false);
  });
  it('sin categorías informa el estado vacío y no permite guardar', () => {
    http.expectOne('/api/categorias').flush([]); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No hay categorías disponibles'); expect(button().disabled).toBe(true);
  });
  it('una descripción mayor a 500 caracteres no se envía', () => {
    load(); fill(); input('descripcion', 'x'.repeat(501)); submit(); http.expectNone('/api/movimientos');
  });
  it.each([1, 2])('para USD opción %s usa la estimación y muestra la conversión definitiva del servidor', async index => {
    load(); vi.useFakeTimers(); fill(); select('moneda', index);
    expect(button().disabled).toBe(true); await vi.advanceTimersByTimeAsync(350);
    http.expectOne(r => r.url === '/api/cotizaciones').flush(JSON.stringify({ importeOriginal: 100.25, moneda: index + 1, importeArs: 100250, cotizacionAplicada: 1000, fechaActualizacionFuenteUtc: '2026-12-10T12:00:00Z', convertidoEnUtc: '2026-12-16T12:00:00Z', esEstimacion: true }));
    fixture.detectChanges(); expect(fixture.nativeElement.textContent).toContain('Esta conversión es provisional'); submit();
    const req = http.expectOne('/api/movimientos'); expect(JSON.parse(req.request.body).cotizacionAplicada).toBeUndefined();
    req.flush(saved(index + 1)); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.confirmacion').textContent).toContain('150.375,00');
  });
  it('un fallo de cotización no impide volver a ARS y guardar', async () => {
    load(); vi.useFakeTimers(); fill(); select('moneda', 1); await vi.advanceTimersByTimeAsync(350);
    http.expectOne(r => r.url === '/api/cotizaciones').flush('{}', { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
    expect(button().disabled).toBe(true); select('moneda', 0); expect(button().disabled).toBe(false);
    submit(); http.expectOne('/api/movimientos').flush(saved());
  });
  it('cambiar el importe cancela la estimación pendiente y exige una nueva antes de guardar', async () => {
    load(); vi.useFakeTimers(); fill(); select('moneda', 1); await vi.advanceTimersByTimeAsync(350);
    const previous = http.expectOne(r => r.url === '/api/cotizaciones');
    input('importe', '200'); expect(previous.cancelled).toBe(true); expect(button().disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(350);
    const current = http.expectOne(r => r.url === '/api/cotizaciones');
    expect(current.request.params.get('importeOriginal')).toBe('200.00');
    current.flush(JSON.stringify({ importeOriginal: 200, moneda: 2, importeArs: 200000, cotizacionAplicada: 1000, fechaActualizacionFuenteUtc: '2026-12-10T12:00:00Z', convertidoEnUtc: '2026-12-16T12:00:00Z', esEstimacion: true }));
    fixture.detectChanges(); expect(button().disabled).toBe(false);
  });
  it('al abandonar el formulario cancela el guardado pendiente', () => {
    load(); fill(); submit(); const req = http.expectOne('/api/movimientos'); fixture.destroy(); expect(req.cancelled).toBe(true);
  });
});
