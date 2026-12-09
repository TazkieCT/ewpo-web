// Same shape as the API error convention in docs/06: code, message, details[].
// `message` is English and is passed through t() by the UI; `params` fills
// placeholders such as {difference}.
export interface ErrorDetail {
  field?: string
  message: string
  params?: Record<string, string | number>
}

export class ApiError extends Error {
  code: string
  details: ErrorDetail[]
  params: Record<string, string | number>

  constructor(code: string, message: string, params: Record<string, string | number> = {}, details: ErrorDetail[] = []) {
    super(message)
    this.code = code
    this.params = params
    this.details = details
  }
}

export function fail(code: string, message: string, params: Record<string, string | number> = {}, details: ErrorDetail[] = []): never {
  throw new ApiError(code, message, params, details)
}
