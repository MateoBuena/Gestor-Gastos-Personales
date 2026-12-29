import { RegistroRequest } from '../Models/auth.models';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// Envía el contrato de registro definido en Models a la API.
@Injectable({ providedIn: 'root' })
export class RegistroService {
  // El cliente HTTP se obtiene mediante la inyección de dependencias de Angular.
  private readonly http = inject(HttpClient);

  // El servidor responderá con 201 o 204; los errores HTTP se propagan al llamador.
  registrar(datos: RegistroRequest): Observable<void> {
    return this.http.post<void>('/api/auth/register', datos);
  }
}
