import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/Configuracion/app.config';
import { App } from './app/Componentes/app/app';

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
