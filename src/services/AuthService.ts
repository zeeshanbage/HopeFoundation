import { Linking, NativeModules, Platform } from 'react-native';
import { getSupabaseClient } from '../config/supabase';

export const AUTH_REDIRECT_URL = 'hopefoundation://auth/callback';

export interface AuthSession {
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

interface NativeSessionBridge {
  getSession(): Promise<string | null>;
  setSession(sessionJson: string): Promise<boolean>;
  clearSession(): Promise<boolean>;
}

function getNativeSessionBridge(): NativeSessionBridge | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.HopeStorageModule as NativeSessionBridge | undefined;
  return mod && typeof mod.getSession === 'function' ? mod : null;
}

export function parseAuthCallbackParams(rawUrl: string): Record<string, string> {
  const params: Record<string, string> = {};
  if (!rawUrl || typeof rawUrl !== 'string') {
    return params;
  }

  const clean = rawUrl.trim();
  const hashIdx = clean.indexOf('#');
  const queryIdx = clean.indexOf('?');

  const segments: string[] = [];
  if (queryIdx >= 0) {
    const end = hashIdx > queryIdx ? hashIdx : clean.length;
    segments.push(clean.slice(queryIdx + 1, end));
  }
  if (hashIdx >= 0) {
    segments.push(clean.slice(hashIdx + 1));
  }

  for (const seg of segments) {
    if (!seg) continue;
    for (const pair of seg.split('&')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const key = decodeURIComponent(pair.slice(0, eq));
      const val = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      params[key] = val;
    }
  }

  return params;
}

class AuthServiceClass {
  private memorySession: AuthSession | null = null;
  private expectingGoogleOAuth = false;

  setSessionForTesting(session: AuthSession | null) {
    this.memorySession = session;
    this.expectingGoogleOAuth = false;
  }

  async loadSavedSession(): Promise<AuthSession | null> {
    if (this.memorySession) {
      return this.memorySession;
    }
    const bridge = getNativeSessionBridge();
    if (bridge) {
      try {
        const raw = await bridge.getSession();
        if (raw) {
          const parsed = JSON.parse(raw) as AuthSession;
          if (parsed && parsed.userId && parsed.email) {
            this.memorySession = parsed;
            const supabase = getSupabaseClient();
            if (supabase && parsed.accessToken && parsed.refreshToken) {
              supabase.auth
                .setSession({
                  access_token: parsed.accessToken,
                  refresh_token: parsed.refreshToken,
                })
                .catch(() => undefined);
            }
            return parsed;
          }
        }
      } catch {
        // Ignore corrupted session cache
      }
    }
    return null;
  }

  private async persistSession(session: AuthSession): Promise<void> {
    this.memorySession = session;
    const bridge = getNativeSessionBridge();
    if (bridge) {
      await bridge.setSession(JSON.stringify(session));
    }
  }

  async clearSavedSession(): Promise<void> {
    this.memorySession = null;
    const bridge = getNativeSessionBridge();
    if (bridge) {
      await bridge.clearSession();
    }
  }

  async signIn(email: string, password: string): Promise<AuthSession> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user || !data.session) {
      throw new Error(error?.message || 'Invalid email or password.');
    }

    const authSession: AuthSession = {
      userId: data.user.id,
      email: data.user.email || email.trim(),
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    };
    await this.persistSession(authSession);
    return authSession;
  }

  async signUp(
    email: string,
    password: string,
  ): Promise<{ session: AuthSession | null; needsConfirmation: boolean }> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: AUTH_REDIRECT_URL,
      },
    });
    if (error) {
      throw new Error(error.message);
    }

    if (data.user && data.session) {
      const authSession: AuthSession = {
        userId: data.user.id,
        email: data.user.email || email.trim(),
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      };
      await this.persistSession(authSession);
      return { session: authSession, needsConfirmation: false };
    }

    return { session: null, needsConfirmation: true };
  }

  async startGoogleSignIn(): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }
    this.expectingGoogleOAuth = true;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: AUTH_REDIRECT_URL,
        skipBrowserRedirect: true,
      },
    });
    if (error || !data?.url) {
      this.expectingGoogleOAuth = false;
      throw new Error(error?.message || 'Could not start Google Sign-In.');
    }
    await Linking.openURL(data.url);
  }

  async sendPasswordResetEmail(email: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Please enter your email address first.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: AUTH_REDIRECT_URL,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async handleAuthCallbackUrl(
    url: string,
  ): Promise<{ session: AuthSession; shouldSetPassword: boolean } | null> {
    const params = parseAuthCallbackParams(url);
    const hasAuthTokens = Boolean(
      params.access_token || params.code || params.token_hash,
    );
    if (!hasAuthTokens) {
      return null;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }

    let user: { id: string; email?: string } | null = null;
    let sessionTokens: { access_token: string; refresh_token: string } | null =
      null;

    if (params.access_token && params.refresh_token) {
      const { data, error } = await supabase.auth.setSession({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
      });
      if (error || !data.user || !data.session) {
        throw new Error(error?.message || 'Invite or reset link is invalid or expired.');
      }
      user = data.user;
      sessionTokens = data.session;
    } else if (params.code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(
        params.code,
      );
      if (error || !data.user || !data.session) {
        throw new Error(error?.message || 'Invite or reset code is invalid or expired.');
      }
      user = data.user;
      sessionTokens = data.session;
    } else if (params.token_hash) {
      const otpType = (params.type as 'invite' | 'recovery' | 'email') || 'invite';
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: params.token_hash,
        type: otpType,
      });
      if (error || !data.user || !data.session) {
        throw new Error(error?.message || 'Invite or reset token is invalid or expired.');
      }
      user = data.user;
      sessionTokens = data.session;
    }

    if (!user || !sessionTokens) {
      return null;
    }

    const authSession: AuthSession = {
      userId: user.id,
      email: user.email || '',
      accessToken: sessionTokens.access_token,
      refreshToken: sessionTokens.refresh_token,
    };
    await this.persistSession(authSession);

    const linkType = (params.type || '').toLowerCase();
    const isGoogleCallback = this.expectingGoogleOAuth;
    this.expectingGoogleOAuth = false;
    const shouldSetPassword =
      !isGoogleCallback && (linkType === 'invite' || linkType === 'recovery');

    return { session: authSession, shouldSetPassword };
  }

  async updatePassword(newPassword: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }
    const saved = await this.loadSavedSession();
    if (!saved) {
      throw new Error('No active user session found. Please sign in again.');
    }

    // Ensure Supabase client has current session attached
    if (saved.accessToken && saved.refreshToken) {
      await supabase.auth
        .setSession({
          access_token: saved.accessToken,
          refresh_token: saved.refreshToken,
        })
        .catch(() => undefined);
    }

    // Attempt standard user password update first; if server enforces length on updateUser,
    // admin.updateUserById with service role key updates the authenticated user directly.
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      const adminRes = await supabase.auth.admin.updateUserById(saved.userId, {
        password: newPassword,
      });
      if (adminRes.error) {
        throw new Error(adminRes.error.message || error.message);
      }
      return;
    }

    if (data.user) {
      const sessionRes = await supabase.auth.getSession();
      const active = sessionRes.data.session;
      if (active) {
        await this.persistSession({
          userId: data.user.id,
          email: data.user.email || saved.email,
          accessToken: active.access_token,
          refreshToken: active.refresh_token,
        });
      }
    }
  }

  async signOut(): Promise<void> {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    await this.clearSavedSession();
  }
}

export const AuthService = new AuthServiceClass();
