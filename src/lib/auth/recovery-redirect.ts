/**
 * Puts a password-recovery link back on the page that can handle it.
 *
 * Supabase decides where a recovery link lands, and it will only honour a
 * redirect that matches its own allow list. When it doesn't match, it falls
 * back to the project's Site URL -- the bare origin -- and sends the person
 * there instead. That is not a hypothetical: an invitation sent in November
 * landed on `https://manage.securetecc.com#access_token=...&type=recovery`
 * with the allow list reading `https://manage.securetecc.com/**`, which ought
 * to have matched and did not.
 *
 * Landing on the origin is worse than an error. The root redirects by session,
 * so the person is bounced to /login or /dashboard with the token trailing
 * behind in the fragment, the Supabase client quietly turns it into a session,
 * and they end up SIGNED IN having never chosen a password -- locked out the
 * moment that session lapses, with nothing having looked wrong.
 *
 * So the app stops relying on the allow list. Wherever a recovery fragment
 * lands, it is forwarded to /reset-password intact.
 *
 * Two things decide the shape of this. A URL fragment never reaches a server,
 * so the check has to run in the browser; and whichever page loads first may
 * construct a Supabase client that consumes the fragment before any React
 * effect of ours could read it. It therefore runs as a blocking inline script
 * during HTML parse, before hydration and before any client exists.
 */

/** Where a recovery link is meant to end up. */
const TARGET = "/reset-password";

/**
 * The script, as source text, for an inline <script> in the document.
 *
 * Written as a string rather than a function so nothing bundles or defers it.
 * It is deliberately small, synchronous and total: any throw would block the
 * page, so the whole body sits in a try/catch and failure simply means the
 * fragment is left alone.
 */
export const RECOVERY_REDIRECT_SCRIPT = `(function(){try{
var h=window.location.hash;
if(!h||h.length<2)return;
if(window.location.pathname==="${TARGET}")return;
var p=new URLSearchParams(h.slice(1));
// A recovery token, or Supabase's own refusal of one -- an expired link is
// still a password reset, and belongs on the page that can say so.
var isRecovery=p.get("type")==="recovery";
var isRecoveryError=!!p.get("error_code")&&/expired|invalid/i.test(p.get("error_description")||p.get("error_code")||"");
if(!isRecovery&&!isRecoveryError)return;
window.location.replace("${TARGET}"+h);
}catch(e){}})();`;

/**
 * The same decision, for the reset page itself to report on.
 *
 * Returns the message to show when the fragment carries a refusal rather than
 * a token. Null when there is nothing wrong to say.
 */
export function recoveryErrorMessage(hash: string): string | null {
  if (!hash || hash.length < 2) return null;
  try {
    const params = new URLSearchParams(hash.slice(1));
    const code = params.get("error_code");
    if (!code) return null;
    if (/expired/i.test(code) || /expired/i.test(params.get("error_description") ?? "")) {
      return "This link has expired. Links can be used once and last 24 hours — choose “Forgot your password?” on the sign-in page to get a new one.";
    }
    return "This link is no longer valid. Choose “Forgot your password?” on the sign-in page to get a new one.";
  } catch {
    return null;
  }
}
