const dateTime = new Intl.DateTimeFormat('es', { dateStyle: 'full', timeStyle: 'short' });

export const formatDate = (iso: string) => dateTime.format(new Date(iso));

const time = new Intl.DateTimeFormat('es', { timeStyle: 'short' });
const day = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });

export const formatTime = (iso: string) => `${time.format(new Date(iso))} h`;
export const formatDay = (iso: string) => day.format(new Date(iso));

export function daysUntil(iso: string): string {
  const startOfDay = (date: Date) => date.setHours(0, 0, 0, 0);
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(new Date())) / 86_400_000);
  if (days <= 0) return 'Hoy';
  return days === 1 ? 'Mañana' : `En ${days} días`;
}

const messageTime = new Intl.DateTimeFormat('es', { dateStyle: 'short', timeStyle: 'short' });

export const formatMessageTime = (iso: string) => messageTime.format(new Date(iso));

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });

export const formatMoney = (cents: number) => money.format(cents / 100);

/** Valor para <input type="datetime-local"> en la zona horaria del usuario. */
export function toLocalInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const fromLocalInput = (value: string) => new Date(value).toISOString();

export function countdown(deadline: string, now: number): string {
  const seconds = Math.max(0, Math.floor((Date.parse(deadline) - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours} h ${minutes} min ${seconds % 60} s`;
}
