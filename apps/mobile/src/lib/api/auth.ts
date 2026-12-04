import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { apiBaseUrl } from "../env";
import { setHomeReadUser } from "./home-read-cache";
import {
  apiFetch,
  beginLoginSession,
  clearTokenSession,
  createApiError,
  getStoredTokenSession,
  parseApiError,
  writeTokenSession
} from "./http";
import type {
  AppleLoginRequest,
  AuthNotice,
  AuthUser,
  CompleteRegistrationRequest,
  CompleteSocialRegistrationRequest,
  DeleteAccountRequest,
  LoginRequest,
  PendingSocialRegistration,
  ResetPasswordRequest,
  SendPasswordResetCodeRequest,
  SendRegistrationCodeRequest,
  SocialLoginResult,
  SocialProvider,
  TokenAuthResponse,
  UpdateProfileRequest,
  VerifyPasswordResetCodeRequest
} from "../types";

WebBrowser.maybeCompleteAuthSession();

function getStringQueryParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }

  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getRuntimeCryptoRandomUuid() {
  const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return cryptoRef?.randomUUID?.() ?? null;
}

async function generateMobileOAuthState(): Promise<string> {
  const runtimeUuid = getRuntimeCryptoRandomUuid();
  if (runtimeUuid) {
    return runtimeUuid;
  }

  try {
    const ExpoCrypto = await import("expo-crypto");
    const nextState = ExpoCrypto.randomUUID?.();
    if (typeof nextState === "string" && nextState.trim()) {
      return nextState;
    }
  } catch {
    // Avoid a hard crash on stale native builds. We surface a controlled login error instead.
  }

  throw createApiError(
    "앱 로그인 보안 모듈을 불러오지 못했어요. 앱을 다시 설치하거나 개발 빌드를 새로 실행한 뒤 다시 시도해 주세요.",
    500,
    "MOBILE_OAUTH_STATE_UNAVAILABLE"
  );
}

async function exchangeSocialCode(code: string): Promise<AuthUser> {
  const response = await fetch(`${apiBaseUrl}/api/auth/token/social/exchange`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      code
    })
  });

  if (!response.ok) {
    throw await parseApiError(response, "소셜 로그인을 완료하지 못했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const response = await apiFetch("/api/auth/me");

  // 토큰을 지우고 만료를 알리는 일은 apiFetch가 그 요청이 쓴 토큰을 보고 한다(갱신 거절). 여기서는 로그인 안 함으로만 본다
  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "현재 로그인 상태를 확인하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

export async function login(request: LoginRequest): Promise<AuthUser> {
  const response = await fetch(`${apiBaseUrl}/api/auth/token/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "로그인에 실패했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function loginWithApple(request: AppleLoginRequest): Promise<AuthUser> {
  const response = await fetch(`${apiBaseUrl}/api/auth/token/apple`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "Apple 로그인에 실패했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function loginWithSocial(provider: SocialProvider): Promise<SocialLoginResult> {
  const redirectUri = Linking.createURL("auth/callback");
  const mobileState = await generateMobileOAuthState();
  const socialLoginUrl = `${apiBaseUrl}/api/auth/social/${provider}/start?${new URLSearchParams({
    appRedirect: redirectUri,
    mobileState
  }).toString()}`;

  const authResult = await WebBrowser.openAuthSessionAsync(socialLoginUrl, redirectUri);
  if (authResult.type !== "success") {
    return { status: "cancelled" };
  }

  const parsedUrl = Linking.parse(authResult.url);
  const exchangeCode = getStringQueryParam(parsedUrl.queryParams?.code);
  const signupToken = getStringQueryParam(parsedUrl.queryParams?.signupToken);
  const resolvedProvider = getStringQueryParam(parsedUrl.queryParams?.provider) as SocialProvider | null;
  const returnedState = getStringQueryParam(parsedUrl.queryParams?.state);
  const errorCode = getStringQueryParam(parsedUrl.queryParams?.error);
  const errorMessage = getStringQueryParam(parsedUrl.queryParams?.message);

  if (returnedState !== mobileState) {
    throw createApiError(
      "소셜 로그인 응답을 안전하게 확인하지 못했어요. 다시 시도해 주세요.",
      400,
      "SOCIAL_LOGIN_STATE_MISMATCH"
    );
  }

  if (errorCode) {
    throw createApiError(errorMessage ?? "소셜 로그인을 완료하지 못했어요.", 400, errorCode);
  }

  if (signupToken) {
    return {
      status: "signup_required",
      token: signupToken,
      provider: resolvedProvider
    };
  }

  if (!exchangeCode) {
    throw createApiError("소셜 로그인 응답을 확인하지 못했어요.", 400, "SOCIAL_LOGIN_CODE_MISSING");
  }

  const user = await exchangeSocialCode(exchangeCode);
  return {
    status: "logged_in",
    user
  };
}

export async function getPendingSocialRegistration(
  token: string
): Promise<PendingSocialRegistration> {
  const query = new URLSearchParams({
    token: token.trim()
  });
  const response = await fetch(`${apiBaseUrl}/api/auth/social/pending?${query.toString()}`, {
    method: "GET"
  });

  if (!response.ok) {
    throw await parseApiError(response, "소셜 가입 정보를 불러오지 못했어요.");
  }

  return (await response.json()) as PendingSocialRegistration;
}

export async function completeSocialRegistration(
  request: CompleteSocialRegistrationRequest
): Promise<AuthUser> {
  const response = await fetch(`${apiBaseUrl}/api/auth/token/social/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "소셜 가입을 완료하지 못했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function logout(): Promise<void> {
  setHomeReadUser(null);
  const tokenSession = await getStoredTokenSession();

  try {
    if (tokenSession?.refreshToken) {
      await fetch(`${apiBaseUrl}/api/auth/token/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          refreshToken: tokenSession.refreshToken
        })
      })
    }
  } catch {
    // Treat logout as best-effort. We still clear local auth state below.
  } finally {
    await clearTokenSession();
  }
}

export async function sendRegistrationCode(
  request: SendRegistrationCodeRequest
): Promise<AuthNotice> {
  const response = await fetch(`${apiBaseUrl}/api/auth/register/send-code`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "인증코드를 보내지 못했어요.");
  }

  return (await response.json()) as AuthNotice;
}

export async function completeRegistration(
  request: CompleteRegistrationRequest
): Promise<AuthUser> {
  const response = await fetch(`${apiBaseUrl}/api/auth/register/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "회원가입을 완료하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

async function postPasswordReset(path: string, request: object, fallbackMessage: string): Promise<AuthNotice> {
  const response = await fetch(`${apiBaseUrl}/api/auth/password-reset/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, fallbackMessage);
  }

  return (await response.json()) as AuthNotice;
}

export function sendPasswordResetCode(request: SendPasswordResetCodeRequest): Promise<AuthNotice> {
  return postPasswordReset("send-code", request, "인증코드를 보내지 못했어요.");
}

export function verifyPasswordResetCode(request: VerifyPasswordResetCodeRequest): Promise<AuthNotice> {
  return postPasswordReset("verify-code", request, "인증코드를 확인하지 못했어요.");
}

export function resetPassword(request: ResetPasswordRequest): Promise<AuthNotice> {
  return postPasswordReset("complete", request, "비밀번호를 바꾸지 못했어요.");
}

export async function updateProfile(request: UpdateProfileRequest): Promise<AuthUser> {
  // 비밀번호를 바꾸면 서버가 모든 기기의 로그인 유지 토큰을 폐기한다. 그래서 이 기기의 새 토큰을 받아 저장한다.
  if (request.newPassword?.trim()) {
    const tokenResponse = await apiFetch("/api/auth/token/profile", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(request)
    });

    if (!tokenResponse.ok) {
      throw await parseApiError(tokenResponse, "프로필 설정을 저장하지 못했어요.");
    }

    const payload = (await tokenResponse.json()) as TokenAuthResponse;
    await writeTokenSession(payload);
    return payload.user;
  }

  const response = await apiFetch("/api/auth/profile", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "프로필 설정을 저장하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

export async function deleteAccount(request: DeleteAccountRequest): Promise<void> {
  const response = await apiFetch("/api/auth/account", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "계정을 삭제하지 못했어요.");
  }
}
