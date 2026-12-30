/** Up to two capital letters for an avatar. */
export function initials(name?: string | null): string {
  const parts = (name ?? '').split(/[\s._@-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** `tenant_admin` → `Tenant Admin`. */
export function roleLabel(role?: string | null): string {
  if (!role) return ''
  return role.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}
