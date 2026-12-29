import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../../Configuracion/app.routes';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';

describe('HU-08: rutas y uso histórico de categorías', () => {
  let http: HttpTestingController; let harness: RouterTestingHarness;
  const item = { id: '11111111-1111-1111-1111-111111111111', name: 'Viajes', type: 2, isArchived: false };
  const active = { id: '22222222-2222-2222-2222-222222222222', name: 'Activa', type: 2, isArchived: false };
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] });
    http = TestBed.inject(HttpTestingController); harness = await RouterTestingHarness.create();
  });
  afterEach(() => http.verify());
  async function login() {
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    await harness.navigateByUrl('/categorias'); http.expectOne('/api/categorias').flush([item, active]); harness.detectChanges();
  }
  it('sin sesión redirige al acceso antes de consultar categorías', async () => {
    await harness.navigateByUrl('/categorias'); expect(TestBed.inject(Router).url).toBe('/iniciar-sesion'); http.expectNone('/api/categorias');
  });
  it('archivar conserva la fila y al abrir un nuevo movimiento excluye esa categoría', async () => {
    await login(); const root = harness.routeNativeElement!;
    (root.querySelector(`button[aria-label="Archivar categoría Viajes de egreso"]`) as HTMLButtonElement).click();
    http.expectOne(`/api/categorias/${item.id}/archivar`).flush(null, { status: 204, statusText: 'No Content' }); harness.detectChanges(); expect(root.textContent).toContain('Viajes');
    await harness.navigateByUrl('/movimientos/nuevo'); http.expectOne('/api/categorias').flush([{ ...item, isArchived: true }, active]); harness.detectChanges();
    const select = harness.routeNativeElement!.querySelector('#categoria') as HTMLSelectElement;
    expect(select.textContent).not.toContain('Viajes'); expect(select.textContent).toContain('Activa');
  });
  it('el listado histórico presenta el nombre confirmado y mantiene la categoría archivada', async () => {
    await login(); const root = harness.routeNativeElement!;
    (root.querySelector('button[aria-label="Renombrar categoría Viajes de egreso"]') as HTMLButtonElement).click(); harness.detectChanges();
    const input = root.querySelector('#nombre-editado') as HTMLInputElement; input.value = 'Historial corregido'; input.dispatchEvent(new Event('input', { bubbles: true }));
    root.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    http.expectOne(`/api/categorias/${item.id}`).flush({ ...item, name: 'Historial corregido' });
    await harness.navigateByUrl('/movimientos'); http.expectOne('/api/categorias').flush([{ ...item, name: 'Historial corregido', isArchived: true }, active]);
    http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify({ registros: [{ id: 'm1', type: 2, categoryId: item.id, categoryName: 'Historial corregido', fecha: '2000-01-01', descripcion: null, importeOriginal: 100, moneda: 1, importeArs: 100, cotizacionAplicada: null, fechaActualizacionFuenteUtc: null, convertidoEnUtc: null }], pagina: 1, tamanioPagina: 20, totalRegistros: 1, totalPaginas: 1, totalArs: 100, ingresosArs: 0, egresosArs: 100, resultadoArs: -100 })); harness.detectChanges();
    const table = harness.routeNativeElement!.querySelector('tbody')!.textContent!; expect(table).toContain('Historial corregido'); expect(table).toContain('Archivada'); expect(table).toContain('100,00');
  });
});
