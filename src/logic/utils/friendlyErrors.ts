/**
 * Friendly Error Mapper for Poké Vicio
 * Transforms technical errors into messages with personality.
 */

import { logger } from './logger.ts';

export const getFriendlyErrorMessage = (error: unknown): string => {
  let message: string;
  let code = '';

  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === 'object' && error !== null) {
    message = 'message' in error ? String(Reflect.get(error, 'message')) : JSON.stringify(error);
    if ('code' in error) {
      code = String(Reflect.get(error, 'code'));
    }
  } else {
    message = String(error);
  }

  // 1. Connectivity Errors (No Internet)
  if (!navigator.onLine) {
    return '¡No tienes conexión a Internet! Revisa tu señal 🌐';
  }

  // 2. Offline Server / Network Errors
  if (message.includes('Failed to fetch') || message.includes('Network Error')) {
    return '¡Ups! El servidor está tomando una siesta (Offline) 💤';
  }

  if (message.includes('TIMEOUT')) {
    return 'El servidor está tardando mucho en responder... ⏳';
  }

  // 3. Authentication & Registration Errors
  if (
    message.includes('profiles_username_key') ||
    (code === '23505' && message.toLowerCase().includes('username'))
  ) {
    return 'Ese nombre de entrenador ya está en uso. ¡Elige otro! 🏷️';
  }

  if (
    message.includes('User already registered') ||
    message.includes('already been registered') ||
    message.includes('profiles_email_key') ||
    (code === '23505' && message.toLowerCase().includes('email'))
  ) {
    return 'Ese email ya está registrado. Intenta iniciar sesión o usa otro 📧';
  }

  if (message.includes('Invalid login credentials')) {
    return 'Email o contraseña incorrectos. ¡Inténtalo de nuevo! ❌';
  }

  if (message.includes('Email not confirmed')) {
    return 'Aún no has confirmado tu email. Revisa tu bandeja de entrada 📧';
  }

  // 4. Maintenance / 503 Errors
  const HTTP_SERVICE_UNAVAILABLE_STATUS_CODE = '503';
  if (
    message.includes(HTTP_SERVICE_UNAVAILABLE_STATUS_CODE) ||
    message.includes('Service Unavailable')
  ) {
    return 'Estamos curando a los Pokémon del servidor (Mantenimiento) 🚧';
  }

  // 5. Bans (Handled elsewhere, but as a safety measure)
  if (message.startsWith('BAN:')) {
    return `🚫 ACCESO DENEGADO: ${message.split(':')[1]}`;
  }

  // Fallback
  logger.error('FriendlyError', 'Error técnico no clasificado mostrado al usuario:', error);
  return 'Algo salió mal. Por favor, intenta de nuevo más tarde 🔧';
};
