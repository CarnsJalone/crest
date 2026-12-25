/** The same rule the API applies (the server has the last word). */
export function validPhone(raw: string): boolean {
  const phone = raw.trim();
  const digits = phone.replace(/\D/g, '').length;
  return phone.length <= 32 && /^\+?[0-9 ()\-.]+$/.test(phone) && digits >= 7 && digits <= 15;
}
