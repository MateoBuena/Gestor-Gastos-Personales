import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideClientHydration } from '@angular/platform-browser';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { authInterceptor } from '../Interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    // Captura errores globales del navegador.
    provideBrowserGlobalErrorListeners(),
    // Configura las rutas de la aplicación.
    provideRouter(routes),
    // Hidrata en el cliente el contenido renderizado en el servidor.
    provideClientHydration(),
    // El interceptor adjunta el Bearer solo a la API propia, sin persistir secretos.
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
  ],
};
