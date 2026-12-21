// The text of a failure that the editor shows to the person. The hooks module
// runs in the Claude session and the editor server runs apart from it, so a
// session that loaded the plugin before an update runs older hooks than the
// server. Such hooks refuse a request kind that is new to them.

// The error that the hooks module gives for a request kind it does not know.
export const UNKNOWN_KIND = 'The request kind is not known.'

export const OLD_HOOKS =
  'The plugin in the Claude session is older than the editor. Run /reload-plugins in that session, then try again.'

// Gives the text to show for an `error` of an answer.
export const failureText = (error: unknown): string => {
  if (typeof error !== 'string' || error === '') return 'The check failed.'
  return error === UNKNOWN_KIND ? OLD_HOOKS : error
}
