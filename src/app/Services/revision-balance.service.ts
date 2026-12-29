import { Injectable, effect, inject, signal } from '@angular/core';
import { VerificarBalanceRequest } from '../Models/balance.models';
import { AuthService } from './auth.service';

// Conserva el formulario de revisión únicamente en memoria y para la sesión actual.
@Injectable({ providedIn: 'root' })
export class RevisionBalanceService {
  private readonly auth = inject(AuthService);
  private readonly contexto = signal<{ token: string; formulario: VerificarBalanceRequest } | null>(null);

  constructor() {
    effect(() => {
      const contexto = this.contexto();
      if (contexto && (!this.auth.usuario() || contexto.token !== this.auth.obtenerToken())) {
        this.contexto.set(null);
      }
    });
  }

  // Devuelve una copia solo mientras la sesión que inició la revisión siga activa.
  obtener(): VerificarBalanceRequest | null {
    const contexto = this.contexto();
    if (!contexto || !this.auth.usuario() || contexto.token !== this.auth.obtenerToken()) return null;
    return { ...contexto.formulario };
  }

  // Vincula una copia del formulario al token de la sesión vigente.
  iniciar(formulario: VerificarBalanceRequest): void {
    const usuario = this.auth.usuario();
    const token = this.auth.obtenerToken();
    if (!usuario || !token) return;
    this.contexto.set({ token, formulario: { ...formulario } });
  }

  // Actualiza únicamente una revisión que ya esté activa para esta sesión.
  actualizarSiActiva(formulario: VerificarBalanceRequest): void {
    if (this.obtener()) this.iniciar(formulario);
  }
}
