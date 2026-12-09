import { createClient } from '@/lib/supabase/client'
import { clearAllTabCache } from '@/lib/tabCache'

export type OAuthProvider = 'google' | 'kakao' | 'apple'

const NATIVE_REDIRECT = 'com.oneidea.memori://auth/callback'
/** HTTPS callback for App Store 1.0 binaries without App/Browser plugins */
const LEGACY_NATIVE_REDIRECT = 'https://memori-seven.vercel.app/auth/callback'

function isNewUser(user: { created_at: string; last_sign_in_at?: string | null }): boolean {
  const createdAt = new Date(user.created_at).getTime()
  const lastSignIn = new Date(user.last_sign_in_at ?? user.created_at).getTime()
  return Math.abs(lastSignIn - createdAt) < 30000
}

function randomNonce(bytes = 32): string {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(message: string): Promise<string> {
  const data = new TextEncoder().encode(message)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

function isAppleCancelError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: string; message?: string; errorMessage?: string }
  const code = String(e.code ?? '').toUpperCase()
  if (
    code.includes('CANCEL') ||
    code === 'SIGN_IN_CANCELED' ||
    code === 'ERR_CANCELED' ||
    code === '1001' // ASAuthorizationError.canceled
  ) {
    return true
  }
  const msg = `${e.message ?? ''} ${e.errorMessage ?? ''}`.toLowerCase()
  return msg.includes('cancel') || msg.includes('canceled') || msg.includes('cancelled')
}

/**
 * Native Sign in with Apple → Supabase id_token.
 * Falls back to false when plugin/platform unavailable so caller can use web OAuth.
 */
async function tryNativeAppleSignIn(): Promise<boolean> {
  const { Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return false
  if (!Capacitor.isPluginAvailable('AppleSignIn')) return false

  const rawNonce = randomNonce()
  const hashedNonce = await sha256Hex(rawNonce)

  const { AppleSignIn, SignInScope } = await import('@capawesome/capacitor-apple-sign-in')

  let result: {
    idToken?: string | null
    identityToken?: string | null
    givenName?: string | null
    familyName?: string | null
  }
  try {
    result = await AppleSignIn.signIn({
      scopes: [SignInScope.Email, SignInScope.FullName],
      nonce: hashedNonce,
    })
  } catch (error) {
    if (isAppleCancelError(error)) {
      // User dismissed sheet — stay on current screen quietly
      return true
    }
    throw error
  }

  const identityToken = result.idToken || result.identityToken
  if (!identityToken) {
    throw new Error('Apple identity token을 받지 못했어요')
  }

  clearAllTabCache()
  const supabase = createClient()
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: identityToken,
    nonce: rawNonce,
  })
  if (error) throw error

  const given = result.givenName?.trim()
  const family = result.familyName?.trim()
  if (given || family) {
    const fullName = [given, family].filter(Boolean).join(' ')
    try {
      await supabase.auth.updateUser({
        data: {
          full_name: fullName,
          name: fullName,
          given_name: given || undefined,
          family_name: family || undefined,
          nickname: fullName,
        },
      })
    } catch (metaErr) {
      console.warn('Apple name metadata update failed:', metaErr)
    }
  }

  const user = data.user
  if (user && isNewUser(user)) {
    window.location.assign('/onboarding?step=3')
  } else {
    window.location.assign('/home')
  }
  return true
}

/**
 * Start OAuth for web or native Capacitor.
 * - Apple on native (with plugin): Sign in with Apple + signInWithIdToken
 * - Native (new): custom URL scheme + Browser.open
 * - Native (1.0 / no App plugin): HTTPS callback + window.location
 * - Web: normal redirect to /auth/callback
 */
export async function signInWithProvider(provider: OAuthProvider): Promise<void> {
  if (provider === 'apple') {
    try {
      const handled = await tryNativeAppleSignIn()
      if (handled) return
    } catch (error) {
      // Plugin missing / not implemented → fall through to web OAuth
      const msg = error instanceof Error ? error.message : String(error)
      const unavailable =
        msg.includes('not implemented') ||
        msg.includes('is not implemented') ||
        msg.includes('UNIMPLEMENTED')
      if (!unavailable) throw error
      console.warn('Native Apple Sign-In unavailable, falling back to web OAuth:', error)
    }
  }

  clearAllTabCache()
  const supabase = createClient()

  const { Capacitor } = await import('@capacitor/core')
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform()
  const hasAppPlugin = isNative && Capacitor.isPluginAvailable('App')
  const hasBrowserPlugin = isNative && Capacitor.isPluginAvailable('Browser')
  const useNativeDeepLink = hasAppPlugin && hasBrowserPlugin

  const options: {
    redirectTo: string
    skipBrowserRedirect?: boolean
    scopes?: string
  } = {
    redirectTo: useNativeDeepLink
      ? NATIVE_REDIRECT
      : isNative
        ? LEGACY_NATIVE_REDIRECT
        : `${window.location.origin}/auth/callback`,
  }

  if (useNativeDeepLink || isNative) {
    // Control navigation ourselves (Browser.open or window.location)
    options.skipBrowserRedirect = true
  }

  if (provider === 'kakao') {
    options.scopes = 'profile_nickname profile_image'
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options,
  })

  if (error) {
    throw error
  }

  if (!data?.url) {
    throw new Error('OAuth URL을 받지 못했어요')
  }

  if (useNativeDeepLink) {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url: data.url })
    return
  }

  if (isNative) {
    // Old binary: no App/Browser — navigate in the WebView
    window.location.href = data.url
    return
  }
  // Web: Supabase redirects when skipBrowserRedirect is unset;
  // if we set it above only for native, web uses automatic redirect.
}
