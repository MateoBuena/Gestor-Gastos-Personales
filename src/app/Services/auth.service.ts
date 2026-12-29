import { LoginRequest, LoginResponse, UsuarioAutenticado } from '../Models/auth.models';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, defer, filter, map, tap, throwError } from 'rxjs';

// Gestiona las solicitudes de autenticación y el ciclo de vida de la sesión.
@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  // Dependencias para las peticiones, la navegación y la detección del navegador.
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly esNavegador = isPlatformBrowser(inject(PLATFORM_ID));
  // La sesión vive solo en memoria, sin almacenamiento local ni cookies.
  private readonly sesion = signal<LoginResponse | null>(null);
  // La vista del usuario se actualiza cuando cambia la sesión.
  readonly usuario = computed(() => this.sesion()?.user ?? null);
  // El temporizador permite cerrar la sesión al llegar su vencimiento.
  private temporizador: ReturnType<typeof setTimeout> | undefined;

  // Al volver a la pestaña se comprueba la expiración, aunque el navegador haya pausado el reloj.
  private readonly comprobarVisibilidad = (): void => {
    if (this.document.visibilityState === 'visible') {
      this.obtenerToken();
    }
  };

  constructor() {
    if (this.esNavegador) {
      this.document.addEventListener('visibilitychange', this.comprobarVisibilidad);
    }
  }

  iniciarSesion(datos: LoginRequest): Observable<void> {
    return this.http.post<LoginResponse>('/api/auth/login', datos).pipe(
      tap((respuesta) => {
        // Solo se conserva una respuesta completa con vencimiento futuro.
        const vencimiento = Date.parse(respuesta?.expiresAtUtc);
        const duracion = vencimiento - Date.now();
        if (
          typeof respuesta?.accessToken !== 'string' ||
          !respuesta.accessToken.trim() ||
          typeof respuesta.expiresAtUtc !== 'string' ||
          typeof respuesta.user?.id !== 'string' ||
          !respuesta.user.id.trim() ||
          typeof respuesta.user.email !== 'string' ||
          !respuesta.user.email.trim() ||
          !Number.isFinite(vencimiento) ||
          duracion <= 0
        ) {
          this.cerrarSesion(true);
          throw new Error('Respuesta de autenticación inválida');
        }

        this.limpiarSesion();
        this.sesion.set(respuesta);
        if (this.esNavegador) {
          this.programarVencimiento();
        }
      }),
      map(() => undefined),
    );
  }

  // Se comprueba la fecha también al usar el token, por si el temporizador se retrasó.
  obtenerToken(): string | null {
    const actual = this.sesion();
    if (!actual) return null;
    if (Date.parse(actual.expiresAtUtc) <= Date.now()) {
      this.cerrarSesion(true);
      return null;
    }
    return actual.accessToken;
  }

  // El perfil se vincula a la sesión activa en el momento de suscribirse.
  obtenerPerfil(): Observable<UsuarioAutenticado> {
    return defer(() => {
      const capturada = this.sesion();
      const token = this.obtenerToken();
      if (!capturada || !token) {
        return throwError(() => new Error('La sesión no está disponible.'));
      }

      return this.http.get<UsuarioAutenticado>('/api/auth/me').pipe(
        // Se descartan las respuestas de sesiones anteriores antes de entregarlas.
        filter(() => this.obtenerToken() === token),
        tap((perfil) => {
          if (
            typeof perfil?.id !== 'string' ||
            perfil.id !== capturada.user.id ||
            typeof perfil.email !== 'string' ||
            !perfil.email.trim()
          ) {
            this.cerrarSesion(true);
            throw new Error('Respuesta de perfil inválida');
          }
          this.sesion.update((actual) =>
            actual?.accessToken === token ? { ...actual, user: perfil } : actual,
          );
        }),
      );
    });
  }

  // El cierre elimina los datos y vuelve a la pantalla de inicio de sesión.
  cerrarSesion(expirada = false): void {
    this.limpiarSesion();
    void this.router.navigate(['/iniciar-sesion'], {
      replaceUrl: true,
      queryParams: expirada ? { sesion: 'expirada' } : {},
    });
  }

  // Se liberan tanto el temporizador como el listener al destruir el servicio.
  ngOnDestroy(): void {
    this.limpiarSesion();
    if (this.esNavegador) {
      this.document.removeEventListener('visibilitychange', this.comprobarVisibilidad);
    }
  }

  private limpiarSesion(): void {
    if (this.temporizador !== undefined) {
      clearTimeout(this.temporizador);
      this.temporizador = undefined;
    }
    this.sesion.set(null);
  }

  // Los vencimientos lejanos se comprueban por tramos para respetar el límite del temporizador.
  private programarVencimiento(): void {
    const actual = this.sesion();
    if (!actual) return;
    const restante = Date.parse(actual.expiresAtUtc) - Date.now();
    if (restante <= 0) {
      this.cerrarSesion(true);
      return;
    }
    this.temporizador = setTimeout(
      () => this.programarVencimiento(),
      Math.min(restante, 2_147_483_647),
    );
  }
}
