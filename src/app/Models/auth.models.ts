// Datos públicos del usuario; no contiene contraseña ni token.
export interface UsuarioAutenticado {
  id: string;
  email: string;
}

// Credenciales enviadas al endpoint de inicio de sesión.
export interface LoginRequest {
  email: string;
  password: string;
}

// Respuesta del servidor que Services conserva únicamente en memoria.
export interface LoginResponse {
  accessToken: string;
  expiresAtUtc: string;
  user: UsuarioAutenticado;
}

// Datos necesarios para registrar una cuenta.
export interface RegistroRequest {
  email: string;
  password: string;
}
