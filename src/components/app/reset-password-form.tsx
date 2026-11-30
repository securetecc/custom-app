"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { recoveryErrorMessage } from "@/lib/auth/recovery-redirect";

const MIN_LENGTH = 8;
const FIELD =
  "w-full rounded-[10px] border border-[rgba(6,225,220,0.24)] bg-[rgba(6,225,220,0.05)] px-4 py-[13px] text-[15px] text-white outline-none transition-colors placeholder:text-[rgba(255,255,255,0.35)] focus:border-[#06E1DC]";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [linkProblem, setLinkProblem] = useState<string | null>(null);

  // The recovery session is established HERE, from the fragment, rather than
  // left to the client's own URL detection.
  //
  // Supabase's verify endpoint hands back an implicit-flow fragment -- an
  // access token and a refresh token in the hash. createBrowserClient did not
  // pick those up, so the form sat on "Waiting for the reset link to be
  // verified" with a perfectly good token in the address bar and the button
  // disabled for ever. Reading them and setting the session explicitly works
  // whatever the client's flow type and detection settings happen to be.
  useEffect(() => {
    // A refused link carries its reason in the fragment and establishes no
    // session, so without this the form would wait on one that is not coming.
    const problem = recoveryErrorMessage(window.location.hash);
    setLinkProblem(problem);
    if (problem) return;

    const supabase = createClient();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) =>
      setReady(!!session),
    );

    const params = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");

    if (accessToken && refreshToken) {
      supabase.auth
        .setSession({ access_token: accessToken, refresh_token: refreshToken })
        .then(({ data, error }) => {
          setReady(!!data.session);
          if (error) setLinkProblem("This link could not be verified. Request a new one from the sign-in page.");
          // The tokens have served their purpose; leaving them in the address
          // bar puts them in history and in anything the person pastes.
          window.history.replaceState(null, "", window.location.pathname);
        });
    } else {
      // Already signed in, or the client consumed the fragment itself.
      supabase.auth.getSession().then(({ data }) => setReady(!!data.session));
    }

    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { error } = await createClient().auth.updateUser({ password });
    setPending(false);

    if (error) {
      setError(error.message);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  const canSubmit = ready && password.length >= MIN_LENGTH && password === confirm && !pending;

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="pw" className="mb-2 block text-xs font-bold uppercase tracking-[1.5px] text-[#06E1DC]">
          New password
        </label>
        <input
          id="pw"
          type="password"
          autoComplete="new-password"
          className={FIELD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      <div>
        <label htmlFor="pw2" className="mb-2 block text-xs font-bold uppercase tracking-[1.5px] text-[#06E1DC]">
          Confirm password
        </label>
        <input
          id="pw2"
          type="password"
          autoComplete="new-password"
          className={FIELD}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>

      {password.length > 0 && password.length < MIN_LENGTH && (
        <p className="text-sm text-[#ff8a8a]">Use at least {MIN_LENGTH} characters.</p>
      )}
      {confirm.length > 0 && password !== confirm && (
        <p className="text-sm text-[#ff8a8a]">Passwords don&apos;t match.</p>
      )}
      {error && <p role="alert" className="text-sm text-[#ff8a8a]">{error}</p>}
      {linkProblem ? (
        <p role="alert" className="text-sm text-[#ff8a8a]">
          {linkProblem}{" "}
          <a href="/login" className="underline">
            Go to sign in
          </a>
        </p>
      ) : (
        !ready && (
          <p className="text-sm text-[rgba(255,255,255,0.55)]">
            Waiting for the reset link to be verified…
          </p>
        )
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="w-full rounded-[10px] bg-[#06E1DC] px-10 py-[15px] text-base font-bold text-[#071E37] transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-[#1a3050] disabled:text-[rgba(255,255,255,0.3)]"
      >
        {pending ? "Saving…" : "Set password"}
      </button>
    </form>
  );
}
