import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { EMPTY, Observable, catchError, defer, filter, tap, throwError } from 'rxjs';
import { Categoria, CrearCategoriaRequest, RenombrarCategoriaRequest } from '../Models/categoria.models';
import { AuthService } from './auth.service';
import { conSesionActual } from './operacion-sesion';

// Administra las categorías de la sesión vigente.
@Injectable({ providedIn: 'root' })
export class CategoriasService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = '/api/categorias';
  private readonly revision = signal(0);
  readonly cambios = this.revision.asReadonly();

  // Consulta todas las categorías de la sesión actual.
  obtenerTodas(): Observable<Categoria[]> {
    return this.consultar<Categoria[]>(this.url);
  }

  // Consulta una categoría por su identificador.
  obtenerPorId(id: string): Observable<Categoria> {
    return this.consultar<Categoria>(this.direccion(id));
  }

  // Crea una categoría y avisa cuando se confirma el cambio.
  crear(datos: CrearCategoriaRequest): Observable<Categoria> {
    return conSesionActual(this.auth, () => this.http.post<Categoria>(this.url, {
      name: datos.name.trim(), type: datos.type,
    })).pipe(tap(() => this.notificarCambio()));
  }

  // Renombra una categoría y avisa cuando se confirma el cambio.
  renombrar(id: string, datos: RenombrarCategoriaRequest): Observable<Categoria> {
    return conSesionActual(this.auth, () => this.http.put<Categoria>(this.direccion(id), {
      name: datos.name.trim(),
    })).pipe(tap(() => this.notificarCambio()));
  }

  // Archiva una categoría y avisa cuando se confirma el cambio.
  archivar(id: string): Observable<void> {
    return conSesionActual(this.auth, () => this.http.patch<void>(this.direccion(id) + '/archivar', null))
      .pipe(tap(() => this.notificarCambio()));
  }

  // Descarta respuestas antiguas y conserva el 401 cuando el interceptor cierra la sesión.
  private consultar<T>(url: string): Observable<T> {
    return defer(() => {
      const token = this.auth.obtenerToken();
      if (token === null) return throwError(() => new Error('La sesión no está disponible.'));

      return this.http.get<T>(url).pipe(
        filter(() => this.auth.obtenerToken() === token),
        catchError((error) => {
          const actual = this.auth.obtenerToken();
          if (actual === token) return throwError(() => error);
          // El interceptor puede cerrar la sesión antes de propagar el 401; no se expone su cuerpo.
          if (actual === null && error instanceof HttpErrorResponse && error.status === 401) {
            return throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }));
          }
          return EMPTY;
        }),
      );
    });
  }

  // Construye la dirección codificando el identificador.
  private direccion(id: string): string {
    return this.url + '/' + encodeURIComponent(id);
  }

  // Incrementa la revisión para informar a los observadores.
  private notificarCambio(): void {
    this.revision.update((valor) => valor + 1);
  }
}
