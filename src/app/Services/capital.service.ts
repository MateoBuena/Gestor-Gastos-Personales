import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { CapitalResponse } from '../Models/capital.models';
import { clasificarCapital } from '../Utils/estado-capital';
import { leerJsonFinanciero } from '../Utils/formato-financiero';
import { AuthService } from './auth.service';
import { conSesionActual } from './operacion-sesion';

@Injectable({ providedIn: 'root' })
export class CapitalService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  obtener(): Observable<CapitalResponse> {
    // El interceptor JWT agrega el token; la sesión determina el usuario.
    // No se envían filtros ni se almacenan respuestas en caché.
    return conSesionActual(this.auth, () =>
      this.http.get('/api/capital', { responseType: 'text' }).pipe(
        map((text) => {
          const res = leerJsonFinanciero<CapitalResponse>(text);
          clasificarCapital(res.capitalTotalArs);
          return res;
        }),
      ),
    );
  }
}
