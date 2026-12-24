/** Map platform diagnostics while preserving unknown provider errors verbatim. */
export function trajectoryFailureKey(message: unknown, code: unknown) {
  switch (code) {
    case 'upstream_error': return 'details.failure.upstreamError'
    case 'upstream_timeout': return 'details.failure.upstreamTimeout'
    case 'monthly_token_limit_exceeded': return 'details.failure.monthlyTokenLimit'
    case 'quota_unavailable': return 'details.failure.quotaUnavailable'
    case 'usage_unavailable': return 'details.failure.usageUnavailable'
    case 'context_length_exceeded': return 'details.failure.contextLength'
    case 'model_not_allowed': return 'details.failure.modelNotAllowed'
    case 'invalid_request': return 'details.failure.invalidRequest'
    case 'unsupported_parameter': return 'details.failure.unsupportedParameter'
    case 'authorization_unavailable': return 'details.failure.authorizationUnavailable'
    case 'internal_error': return 'details.failure.internalError'
    case 'invalid_access_token': return 'details.failure.invalidAccessToken'
    case 'session_expired': return 'details.failure.sessionExpired'
    case 'session_revoked': return 'details.failure.sessionRevoked'
    case 'seat_revoked': return 'details.failure.seatRevoked'
    case 'dsh_disabled': return 'details.failure.dshDisabled'
    case 'user_disabled': return 'details.failure.userDisabled'
    case 'tenant_unavailable': return 'details.failure.tenantUnavailable'
    case 'STREAM_CLOSED': return 'details.failure.streamClosed'
    case 'EMPTY_RESPONSE': return 'details.failure.emptyResponse'
    case 'UNKNOWN_MODEL': return 'details.failure.unknownModel'
    case 'INVALID_RESPONSE': return 'details.failure.invalidResponse'
    case 'enterprise_models_unavailable': return 'details.failure.enterpriseModelsUnavailable'
    case 'enterprise_session_changed': return 'details.failure.enterpriseSessionChanged'
    case 'enterprise_chat_busy': return 'details.failure.enterpriseChatBusy'
  }
  if (code === 'UNSUPPORTED_CONTENT') {
    switch (message) {
      case 'Image input is unavailable for this model or message role.': return 'details.failure.unsupportedImageInput'
      case 'Image attachment is unavailable.': return 'details.failure.unsupportedImageAttachment'
      case 'Use at most ten images per request.': return 'details.failure.unsupportedImageCount'
      case 'Image request exceeds the size limit.': return 'details.failure.unsupportedImageSize'
      default: return undefined
    }
  }
  if (code === 'UNSUPPORTED_OPTION' && typeof message === 'string' && message.includes('does not support tools')) return 'details.failure.unsupportedTools'
  if (code === 'CONTEXT_WINDOW_EXCEEDED' && message === 'Model context length exceeded') return 'details.failure.contextLength'
  return undefined
}
