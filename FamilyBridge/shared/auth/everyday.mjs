// Public client settings only. Each app chooses its own session storage key.
export const url = 'https://jsnkreisuvrieigfprnm.supabase.co'
export const publishableKey = 'sb_publishable_cKgpt3lSOa6TmmNuGS4APg_2mv_0t3X'
export async function verifyIdentity(token) {
  if (!token || token.length > 8192) return null
  const response = await fetch(url+'/auth/v1/user',{
    headers:{apikey:publishableKey,Authorization:'Bearer '+token},
    signal:AbortSignal.timeout(8000)
  })
  if (response.status===401 || response.status===403) return null
  if (!response.ok) throw Error('Identity provider unavailable')
  const user=await response.json()
  return user.email_confirmed_at && !user.is_anonymous ? user.id : null
}