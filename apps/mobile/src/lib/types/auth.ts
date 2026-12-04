export type SocialProvider = "naver" | "google" | "kakao";

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  socialProvider?: string | null;
  admin: boolean;
}

export interface PendingSocialRegistration {
  provider: string;
  suggestedDisplayName: string;
  returnTo: string;
}

export interface CompleteSocialRegistrationRequest {
  token: string;
  displayName: string;
}

export type SocialLoginResult =
  | {
      status: "logged_in";
      user: AuthUser;
    }
  | {
      status: "signup_required";
      token: string;
      provider?: SocialProvider | null;
    }
  | {
      status: "cancelled";
    };

export interface AuthNotice {
  email: string;
  message: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface AppleLoginRequest {
  identityToken: string;
  email?: string | null;
  fullName?: string | null;
}

export interface SendRegistrationCodeRequest {
  email: string;
}

export interface SendPasswordResetCodeRequest {
  email: string;
}

export interface VerifyPasswordResetCodeRequest {
  email: string;
  code: string;
}

export interface ResetPasswordRequest {
  email: string;
  code: string;
  newPassword: string;
}

export interface CompleteRegistrationRequest {
  email: string;
  code: string;
  password: string;
  displayName: string;
}

export interface UpdateProfileRequest {
  displayName: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface DeleteAccountRequest {
  confirmationText: string;
  currentPassword?: string;
  // Apple 로그인 계정이 탈퇴할 때 Apple 로그인을 다시 받아 얻는 일회용 코드. 서버가 Apple 토큰을 해지한다.
  appleAuthorizationCode?: string;
}

export interface TokenAuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresInSeconds: number;
  refreshTokenExpiresInSeconds: number;
}
