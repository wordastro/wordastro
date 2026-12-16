export const AUTH_STATUSES = [
  { status: "registered", variant: "success", text: "Your account has been created." },
  { status: "closed", variant: "warning", text: "Registration is closed." },
  {
    status: "exists",
    variant: "destructive",
    text: "An account with this email already exists.",
  },
  {
    status: "invalid",
    variant: "destructive",
    text: "Please check your details and try again.",
  },
  { status: "signed-in", variant: "success", text: "You are signed in." },
  { status: "signed-out", variant: "success", text: "You have been signed out." },
  { status: "limited", variant: "warning", text: "Too many requests. Please try again later." },
  { status: "error", variant: "destructive", text: "Something went wrong. Please try again." },
] as const

export type AuthMode = "register" | "login" | "logout"

export interface AuthFieldView {
  name: string
  label: "name" | "email" | "password"
  type: "text" | "email" | "password"
  autocomplete: string
  required: true
  minlength?: number
}

export function authFields(mode: AuthMode): AuthFieldView[] {
  if (mode === "logout") return []
  const password: AuthFieldView = {
    name: "password",
    label: "password",
    type: "password",
    autocomplete: mode === "register" ? "new-password" : "current-password",
    required: true,
    ...(mode === "register" ? { minlength: 8 } : {}),
  }
  const email: AuthFieldView = {
    name: "email",
    label: "email",
    type: "email",
    autocomplete: "email",
    required: true,
  }
  if (mode === "login") return [email, password]
  return [
    {
      name: "name",
      label: "name",
      type: "text",
      autocomplete: "name",
      required: true,
    },
    email,
    password,
  ]
}

export const authSubmitText = (mode: AuthMode) =>
  mode === "register" ? "Create account" : mode === "login" ? "Sign in" : "Sign out"
