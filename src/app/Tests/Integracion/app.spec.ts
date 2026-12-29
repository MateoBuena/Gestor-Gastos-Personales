import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { Panel } from '../../Paginas/panel/panel';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../Configuracion/app.routes';
import { AuthService } from '../../Services/auth.service';

// HU13: conservar el alcance de navegación sin consultar el nuevo informe.
@Component({ selector: 'app-totales-categorias', standalone: true, template: '' })
class TotalesCategoriasStub {}

describe('Integración de rutas', () => {
  // Configura el router real y el transporte HTTP de prueba para las pantallas diferidas.
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).overrideComponent(Panel, { remove: { imports: [TotalesCategorias] }, add: { imports: [TotalesCategoriasStub] } });
  });

  // La ruta raíz muestra el formulario de inicio de sesión tras la redirección.
  it('redirige la raíz al inicio de sesión y muestra sus controles', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');

    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    const pantalla = harness.routeNativeElement as HTMLElement;
    expect(pantalla.querySelector('h1')?.textContent).toContain('Iniciar sesión');
    expect(pantalla.querySelector('form input[type="email"]')).not.toBeNull();
    expect(pantalla.querySelector('form input[type="password"]')).not.toBeNull();
    expect(pantalla.querySelector('a[href="/registro"]')).not.toBeNull();
  });

  // Una ruta desconocida también conduce al inicio de sesión.
  it('redirige una ruta desconocida al inicio de sesión', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/ruta-desconocida');

    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Iniciar sesión');
  });

  // El parámetro de registro exitoso muestra la confirmación en inicio de sesión.
  it('muestra la confirmación cuando el registro fue exitoso', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/iniciar-sesion?registro=exitoso');

    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent)
      .toContain('Tu cuenta se creó correctamente.');
  });

  // Sin el parámetro no se presenta una confirmación de cuenta creada.
  it('no muestra la confirmación sin el parámetro de registro', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/iniciar-sesion');

    expect(harness.routeNativeElement?.querySelector('[role="status"]')).toBeNull();
    expect(harness.routeNativeElement?.textContent).not.toContain('Tu cuenta se creó correctamente.');
  });

  it('HU-02: bloquea el acceso directo al panel sin sesión', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/panel');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    expect(harness.routeNativeElement?.querySelector('input[type="password"]')).not.toBeNull();
    TestBed.inject(HttpTestingController).expectNone('/api/auth/me');
  });

  it('HU-04: la ruta de registro de movimientos requiere sesión', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/movimientos/nuevo');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    TestBed.inject(HttpTestingController).expectNone('/api/categorias');
  });

  it('HU-05: el listado requiere sesión antes de consultar categorías o movimientos', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/movimientos?pagina=2');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    TestBed.inject(HttpTestingController).expectNone(r => r.url === '/api/movimientos' || r.url === '/api/categorias');
  });

  it('HU-06: la edición requiere sesión sin consultar el movimiento ni categorías', async () => {
    const harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/movimientos/m1/editar');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    TestBed.inject(HttpTestingController).expectNone(r => r.url === '/api/movimientos/m1' || r.url === '/api/categorias');
  });

  it('HU-04: la ruta autenticada muestra el formulario y consulta categorías', async () => {
    autenticar();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/movimientos/nuevo');
    TestBed.inject(HttpTestingController).expectOne('/api/categorias').flush([]);
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Registrar movimiento');
    expect(harness.routeNativeElement?.querySelector('#importe')).not.toBeNull();
    TestBed.inject(HttpTestingController).verify();
  });

  function autenticar() {
    TestBed.inject(AuthService).iniciarSesion({ email: 'persona@example.com', password: 'Clave1!' }).subscribe();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/login').flush({
      accessToken: 'token', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(),
      user: { id: 'a', email: 'persona@example.com' },
    });
  }

  for (const path of ['/panel', '/registro', '/iniciar-sesion']) {
    it(`HU-02: con sesión ${path} termina en el panel privado`, async () => {
      autenticar();
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);
      TestBed.inject(HttpTestingController).expectOne('/api/auth/me').flush({ id: 'a', email: 'persona@example.com' });
      harness.detectChanges();
      // Responde la consulta de la nueva tarjeta del panel.
      TestBed.inject(HttpTestingController).match('/api/capital').forEach(req => req.flush({ capitalTotalArs: 0 }));
      // HU11: resolver la nueva consulta del panel sin añadir casos de prueba.
      TestBed.inject(HttpTestingController).match(req => req.url === '/api/resumen').forEach(req => req.flush({
        fechaDesde: req.request.params.get('fechaDesde'), fechaHasta: req.request.params.get('fechaHasta'),
        ingresosArs: 0, egresosArs: 0, resultadoArs: 0, totalMovimientos: 0,
      }));
      // Prepara la respuesta para el nuevo componente de evolución del panel.
      harness.detectChanges();
      TestBed.inject(HttpTestingController).match(req => req.url === '/api/evolucion').forEach(req => req.flush({
        fechaDesde: req.request.params.get('fechaDesde'), fechaHasta: req.request.params.get('fechaHasta'),
        puntos: [], totalMovimientos: 0,
      }));
      expect(TestBed.inject(Router).url).toBe('/panel');
      expect(harness.routeNativeElement?.textContent).toContain('persona@example.com');
      TestBed.inject(HttpTestingController).verify();
    });
  }
});
