import { useQuery } from '@tanstack/react-query'
import { meApi } from '@/api/authApi'
import { useAuthStore } from '@/store/authStore'

/** The signed-in user's profile. Cached per user id, so switching accounts never shows the old name. */
export function useMe() {
  const token = useAuthStore((s) => s.accessToken)
  const userId = useAuthStore((s) => s.username) // holds the JWT sub (user id)
  return useQuery({
    queryKey: ['me', userId],
    queryFn: () => meApi(token!),
    enabled: !!token && !!userId,
    staleTime: 5 * 60_000,
  })
}
