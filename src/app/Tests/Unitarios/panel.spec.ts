import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { Panel } from '../../Paginas/panel/panel';
import { CapitalTotal } from '../../Componentes/capital-total/capital-total';
import { ResumenPeriodo } from '../../Componentes/resumen-periodo/resumen-periodo';
import { EvolucionPeriodo } from '../../Componentes/evolucion-periodo/evolucion-periodo';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';

// Aísla el hijo, que no es objeto de estas pruebas de perfil.
@Component({ selector: 'app-capital-total', standalone: true, template: '' })
class CapitalTotalStub {}

// HU11: el resumen tampoco forma parte de estas comprobaciones del perfil.
@Component({ selector: 'app-resumen-periodo', standalone: true, template: '' })
class ResumenPeriodoStub {}

// La evolución tampoco forma parte de estas comprobaciones del perfil.
@Component({ selector: 'app-evolucion-periodo', standalone: true, template: '' })
class EvolucionPeriodoStub {}

// HU13: el informe se aísla para conservar el alcance de las pruebas de perfil.
@Component({ selector: 'app-totales-categorias', standalone: true, template: '' })
class TotalesCategoriasStub {}

describe('HU-02/HU-03: panel privado', () => {
  let fixture: ComponentFixture<Panel>;
  let http: HttpTestingController;
  let auth: AuthService;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Panel], providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] })
      .overrideComponent(Panel, { remove: { imports: [CapitalTotal, ResumenPeriodo, EvolucionPeriodo, TotalesCategorias] }, add: { imports: [CapitalTotalStub, ResumenPeriodoStub, EvolucionPeriodoStub, TotalesCategoriasStub] } })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    fixture = TestBed.createComponent(Panel);
    fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });
  it('muestra carga y presenta el perfil obtenido del backend', () => {
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Cargando perfil');
    const req = http.expectOne('/api/auth/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token');
    req.flush({ id: 'a', email: 'actualizado@example.com' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('actualizado@example.com');
  });
  it('muestra error y permite reintentar la consulta de perfil', () => {
    http.expectOne('/api/auth/me').flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Ocurrió un error');
    fixture.nativeElement.querySelector('[role="alert"] button').click();
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'a@example.com' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });
  it('cerrar sesión elimina los datos privados visibles', () => {
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'a@example.com' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector('header button').click();
    fixture.detectChanges();
    expect(auth.obtenerToken()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('a@example.com');
  });
  it('un 401 limpia la identidad visible y exige un nuevo acceso', () => {
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(auth.usuario()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('a@example.com');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/iniciar-sesion'], { replaceUrl: true, queryParams: { sesion: 'expirada' } });
  });

  it.each([
    [403, 'No tenés permiso para realizar esta acción.'],
    [404, 'El recurso solicitado no está disponible.'],
  ])('HU-03: presenta HTTP %s sin exponer detalles del servidor', (status, expected) => {
    http.expectOne('/api/auth/me').flush({ detail: 'cuenta privada B' }, { status, statusText: 'Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(expected);
    expect(fixture.nativeElement.textContent).not.toContain('cuenta privada B');
    expect(auth.obtenerToken()).toBe('token');
  });

  it('HU-03: cambiar de cuenta elimina la identidad anterior aunque llegue un perfil tardío', () => {
    const old = http.expectOne('/api/auth/me');
    auth.iniciarSesion({ email: 'b@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-b', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'b', email: 'b@example.com' } });
    old.flush({ id: 'a', email: 'privado-a@example.com' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('b@example.com');
    expect(fixture.nativeElement.textContent).not.toContain('privado-a@example.com');
    expect(fixture.nativeElement.textContent).not.toContain('a@example.com');
  });

  it('HU-03: un perfil pendiente no vuelve a mostrar datos después de cerrar sesión', () => {
    const old = http.expectOne('/api/auth/me');
    fixture.nativeElement.querySelector('header button').click();
    old.flush({ id: 'a', email: 'privado-a@example.com' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.usuario')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('privado-a@example.com');
  });
});
