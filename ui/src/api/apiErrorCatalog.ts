/**
 * Backend error sentences the user can actually see, mapped to locale keys
 * (`api_error.<key>`) so they follow the UI language. The backend writes some
 * in English and some in Indonesian; both are listed. Matching is a
 * case-insensitive prefix; entries flagged `keepDetail` keep what follows
 * the prefix (": <owner name>"), the rest drop it. Unlisted messages are shown as the server sent them.
 */
export const API_ERROR_CATALOG: ReadonlyArray<readonly [prefix: string, key: string, keepDetail?: boolean]> = [
  // Enrollment / faces
  ['This face is already enrolled for another user', 'duplicate_face', true],
  ['Biometric consent required', 'consent_required'],
  ['biometric consent not granted', 'consent_required'],
  ['Provide 1–3 face images', 'face_count'],
  ['at least one image is required', 'face_count'],
  ['Face not recognized', 'face_not_recognized'],
  ['expected exactly 1 face', 'one_face'],
  ['invalid or corrupt image', 'image_unreadable'],
  ['empty image', 'image_unreadable'],
  ['Guardian name is required', 'guardian_required'],
  ['Embed session expired', 'embed_expired'],
  ['Invalid or used embed session', 'embed_invalid'],
  // Tenant scope / access
  ['Tenant context required', 'tenant_context'],
  ['No tenant context', 'tenant_context'],
  ['Tenant is suspended', 'tenant_suspended'],
  ['Insufficient permissions', '403'],
  ["Feature '", 'feature_unavailable'],
  ['Too many attempts', '429'],
  // Auth
  ['Invalid credentials', 'invalid_credentials'],
  ['Current password is incorrect', 'wrong_password'],
  ['Invalid or expired', '401'],
  // Not found
  ['Tenant not found', 'tenant_not_found'],
  ['User not found', 'user_not_found'],
  ['Device not found', 'device_not_found'],
  ['Schedule not found', 'schedule_not_found'],
  ['API key not found', 'api_key_not_found'],
  ['Attendance record not found', 'attendance_not_found'],
  ['Record not found', '404'],
  // Conflicts / validation
  ['username, email or external_id already exists', 'user_exists'],
  ['username already exists', 'username_exists'],
  ['Confirmation does not match the tenant slug', 'slug_mismatch'],
  ["'to' must not be earlier than 'from'", 'date_range'],
  // Attendance (backend writes these in Indonesian)
  ['Sudah check-in hari ini', 'already_checked_in'],
  ['Belum ada check-in aktif hari ini', 'no_active_checkin'],
  ['Baru saja absen', 'too_soon'],
  ['Absensi hari ini sudah lengkap', 'day_complete'],
  // Devices (backend writes these in Indonesian)
  ['Token perangkat lama tidak tersimpan', 'device_token_lost'],
  ['Perangkat sudah dicabut', 'device_revoked'],
  ['Device tokens are disabled', 'device_tokens_disabled'],
  // Attendance links & self check-in
  ['Attendance link expired or revoked', 'link_expired'],
  ['Invalid attendance link', 'link_invalid'],
  ['Link not found', 'link_not_found'],
  ['made before links could be copied again', 'link_token_lost'],
  ['Face does not match the signed-in account', 'face_not_you'],
  ['Your face is not enrolled yet', 'self_not_enrolled'],
  ['Only members of a tenant can record', 'self_not_member'],
  ['Your account cannot record attendance', 'self_inactive'],
  ['Missing credentials', 'link_missing'],
]
