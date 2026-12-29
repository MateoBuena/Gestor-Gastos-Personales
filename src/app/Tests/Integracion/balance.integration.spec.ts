import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Balance } from '../../Paginas/balance/balance';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';

describe('HU-15: formulario de balance con servicios, autenticación e interceptor reales', () => {
  let fixture: ComponentFixture<Balance>; let http: HttpTestingController; let auth: AuthService;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-23T01:00:00Z'));
    await TestBed.configureTestingModule({ imports: [Balance], providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true); login();
    fixture = TestBed.createComponent(Balance); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify(); vi.restoreAllMocks(); vi.useRealTimers(); });
  function login(id = 'a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  function root(): HTMLElement { return fixture.nativeElement; }
  function field(id: string): HTMLInputElement { return root().querySelector(`#balance-${id}`)!; }
  function input(id: string, value: string) { const el = field(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges(); }
  function fill(amount = '110000') { input('corte', '2000-01-03'); input('saldo', amount); }
  function submit() { root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); fixture.detectChanges(); }
  function request() { return http.expectOne('/api/balance/verificar'); }
  function response(balance = '110000', difference = '0', large = false) {
    request().flush(`{"fechaCorte":"2000-01-03","ingresosArs":${large ? '19999999999999999.98' : '150000'},"egresosArs":${large ? '0' : '40000'},"capitalRegistradoArs":${large ? '19999999999999999.98' : '110000'},"saldoRealArs":${balance},"diferenciaArs":${difference}}`); fixture.detectChanges();
  }
  it('inicia el corte en hoy de Buenos Aires, saldo vacío y sin verificación automática', () => {
    expect(field('corte').value).toBe('2026-12-22'); expect(field('saldo').value).toBe(''); http.expectNone('/api/balance/verificar'); expect(root().querySelector('dl')).toBeNull();
  });
  it('envía corte/saldo exactos con JWT, informa carga y bloquea doble envío', () => {
    fill('-1,23'); submit(); const req = request();
    expect(req.request.method).toBe('POST'); expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); expect(req.request.body).toBe('{"fechaCorte":"2000-01-03","saldoRealArs":-1.23}');
    expect(root().querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true); expect(root().querySelector('[aria-label="Resultado del balance"]')!.getAttribute('aria-busy')).toBe('true');
    submit(); http.expectNone('/api/balance/verificar'); req.flush('{"fechaCorte":"2000-01-03","ingresosArs":0,"egresosArs":0,"capitalRegistradoArs":0,"saldoRealArs":-1.23,"diferenciaArs":-1.23}'); fixture.detectChanges(); expect(root().querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
  });
  it.each([
    ['112000', '2000', 'Tenés más dinero real'], ['108000', '-2000', 'Tenés menos dinero real'], ['110000', '0', 'coinciden'],
  ])('saldo %s muestra cinco componentes y explicación de diferencia %s', (balance, difference, message) => {
    fill(balance); submit(); response(balance, difference);
    const values = Array.from(root().querySelectorAll('dd')).map(el => el.textContent);
    expect(values).toHaveLength(5); expect(values.slice(0, 3)).toEqual(['ARS 150.000,00', 'ARS 40.000,00', 'ARS 110.000,00']);
    expect(root().textContent).toContain('Comparación al 03/01/2000'); expect(root().textContent).toContain(message);
    if (difference === '0') expect(root().textContent).toContain('Podrían existir omisiones que se compensen'); else expect(root().textContent).not.toContain('Podrían existir omisiones');
    expect(root().querySelector('.diferencia')!.textContent).toContain(difference === '2000' ? 'ARS 2.000,00' : difference === '-2000' ? 'ARS -2.000,00' : 'ARS 0,00');
  });
  it.each(['0', '-10.25'])('permite saldo real %s sin tratarlo como campo omitido', amount => {
    fill(amount); submit(); const req = request(); expect(JSON.parse(req.request.body).saldoRealArs).toBe(Number(amount)); req.flush('{"fechaCorte":"2000-01-03","ingresosArs":0,"egresosArs":0,"capitalRegistradoArs":0,"saldoRealArs":0,"diferenciaArs":0}');
  });
  it('muestra importes grandes y diferencia de un centavo exactamente', () => {
    fill('19999999999999999.99'); submit(); response('19999999999999999.99', '0.01', true);
    expect(root().querySelector('dl')!.textContent).toContain('ARS 19.999.999.999.999.999,98'); expect(root().querySelector('dl')!.textContent).toContain('ARS 19.999.999.999.999.999,99'); expect(root().querySelector('.diferencia')!.textContent).toContain('ARS 0,01');
  });
  it.each([['saldo', '1.001'], ['saldo', ''], ['corte', '']])('formulario inválido %s=%s no consulta y marca el campo', (id, value) => {
    fill(); input(id, value); submit(); http.expectNone('/api/balance/verificar'); expect(field(id).getAttribute('aria-invalid')).toBe('true'); expect(root().querySelector('[role=alert]')).not.toBeNull();
  });
  it.each(['saldo', 'corte'])('editar %s elimina el resultado previo sin consultar automáticamente', id => {
    fill(); submit(); response(); input(id, id === 'saldo' ? '112000' : '2000-01-04');
    expect(root().querySelector('dl')).toBeNull(); http.expectNone('/api/balance/verificar');
  });
  it('editar mientras consulta cancela la solicitud y no presenta su resultado anterior', () => {
    fill(); submit(); const pending = request(); input('saldo', '112000'); expect(pending.cancelled).toBe(true); expect(root().querySelector('dl')).toBeNull();
    submit(); response('112000', '2000'); expect(root().textContent).toContain('Tenés más dinero real');
  });
  it.each([400, 403, 500, 0])('fallo %s conserva formulario, no simula coincidencia y admite nueva comparación', status => {
    fill('108000'); submit(); const req = request();
    if (status === 0) req.error(new ProgressEvent('error')); else req.flush('{"detail":"saldo privado interno"}', { status, statusText: 'Error' }); fixture.detectChanges();
    expect(field('corte').value).toBe('2000-01-03'); expect(field('saldo').value).toBe('108000'); expect(root().querySelector('[role=alert]')).not.toBeNull(); expect(root().querySelector('dl')).toBeNull(); expect(root().textContent).not.toContain('saldo privado interno');
    submit(); response('108000', '-2000'); expect(root().textContent).toContain('Tenés menos dinero real');
  });
  it('cambio de cuenta cancela consulta, limpia saldo y no reutiliza la solicitud anterior', () => {
    fill(); submit(); const pending = request(); login('b'); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(field('saldo').value).toBe(''); expect(field('corte').value).toBe('2026-12-22'); expect(root().querySelector('dl')).toBeNull(); http.expectNone('/api/balance/verificar');
    fill('-777'); submit(); const current = request(); expect(current.request.headers.get('Authorization')).toBe('Bearer token-b'); current.flush('{"fechaCorte":"2000-01-03","ingresosArs":0,"egresosArs":777,"capitalRegistradoArs":-777,"saldoRealArs":-777,"diferenciaArs":0}');
  });
  it('cerrar sesión limpia saldo y comparación visibles', () => {
    fill(); submit(); response(); auth.cerrarSesion(); fixture.detectChanges(); expect(field('saldo').value).toBe(''); expect(root().querySelector('dl')).toBeNull();
  });
  it('401 cierra sesión y no presenta resultado falso', () => {
    fill(); submit(); request().flush('{}', { status: 401, statusText: 'Unauthorized' }); fixture.detectChanges(); expect(auth.usuario()).toBeNull(); expect(field('saldo').value).toBe(''); expect(root().querySelector('dl')).toBeNull();
  });
  it('perfil con mismo token conserva resultado y no vuelve a verificar', () => {
    fill(); submit(); response(); auth.obtenerPerfil().subscribe(); http.expectOne('/api/auth/me').flush({ id: 'a', email: 'nuevo@example.com' }); fixture.detectChanges();
    http.expectNone('/api/balance/verificar'); expect(root().querySelector('dl')).not.toBeNull();
  });
  it('movimiento confirmado invalida comparación sin repetirla automáticamente', () => {
    fill(); submit(); response(); TestBed.inject(MovimientosService).eliminar('m1').subscribe(); http.expectOne('/api/movimientos/m1').flush(null); fixture.detectChanges();
    expect(root().querySelector('dl')).toBeNull(); expect(field('saldo').value).toBe('110000'); expect(root().textContent).toContain('Los movimientos cambiaron'); http.expectNone('/api/balance/verificar');
  });
  it('comparar no crea ajustes ni cambia revisión, almacenamiento o URL', () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem'); const previousUrl = TestBed.inject(Router).url;
    fill(); submit(); response(); expect(TestBed.inject(MovimientosService).cambios()).toBe(0); expect(writes).not.toHaveBeenCalled(); expect(TestBed.inject(Router).url).toBe(previousUrl);
    http.expectNone(r => r.url === '/api/movimientos' || ['PUT', 'PATCH', 'DELETE'].includes(r.method)); expect(root().textContent).toContain('Esta comparación no genera ajustes ni historial');
  });
  it('destruir la vista cancela la verificación pendiente', () => {
    fill(); submit(); const pending = request(); fixture.destroy(); expect(pending.cancelled).toBe(true);
  });
});

describe('HU-15: ruta de balance y consulta sin filtros del panel', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] }));
  afterEach(() => TestBed.inject(HttpTestingController).verify());
  it('sin sesión protege /balance y no realiza la verificación', async () => {
    const harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/balance');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion'); TestBed.inject(HttpTestingController).expectNone(r => r.url === '/api/balance/verificar');
  });
  it('con sesión muestra el balance y verifica solo el corte, sin heredar límite inicial/tipo/categoría', async () => {
    const http = TestBed.inject(HttpTestingController); TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    const harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/balance?fechaDesde=2000-01-03&fechaHasta=2000-01-03&type=2&categoryId=anterior');
    const root = harness.routeNativeElement!;
    for (const [id, value] of [['corte', '2000-01-03'], ['saldo', '110000']]) { const el = root.querySelector<HTMLInputElement>(`#balance-${id}`)!; el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); harness.detectChanges(); const req = http.expectOne('/api/balance/verificar');
    expect(JSON.parse(req.request.body)).toEqual({ fechaCorte: '2000-01-03', saldoRealArs: 110000 }); expect(req.request.params.keys()).toEqual([]);
    req.flush('{"fechaCorte":"2000-01-03","ingresosArs":150000,"egresosArs":40000,"capitalRegistradoArs":110000,"saldoRealArs":110000,"diferenciaArs":0}'); harness.detectChanges();
    expect(root.querySelector('dl')!.textContent).toContain('ARS 150.000,00'); expect(root.textContent).toContain('Volver al panel');
  });
});
