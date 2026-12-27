import { useCallback } from "react";
import { api, loadAccount, useAccount } from "./account";
import { linkTo, navigate, useSearchParam } from "./router";
import { TopLayout } from "./ui/Chrome";
import { useAction, useLoaded } from "./ui/common";
import { Loading } from "./ui/Loading";

/** `/staff-invite?code=…`: from an invite to the staff, sign in or sign up and turn the access on. */
export function StaffInviteScreen() {
  const code = useSearchParam("code") ?? "";
  const account = useAccount();
  const load = useCallback(
    () => api<{ ok: true }>("/api/staff-invite/check", { method: "POST", body: { code } }),
    [code],
  );
  const invite = useLoaded(load);
  const activating = useAction();
  const user = account.status === "ready" ? account.user : null;

  return (
    <TopLayout active={null} className="account-page" column>
      <div className="screen">
        <header className="stack">
          <h1 className="page-title">Join the Whizard staff</h1>
          {invite.data && (
            <p>
              Activate your access to help run Whizard. You’ll only see the parts you’ve been given.
            </p>
          )}
        </header>
        {invite.error ? (
          <p className="error" role="alert">
            {code ? invite.error : "This link is missing its code. Open it again from the invite."}
          </p>
        ) : !invite.data || account.status === "loading" ? (
          <Loading />
        ) : user ? (
          <div className="stack">
            <button
              className="btn btn-primary btn-block"
              disabled={activating.busy}
              onClick={() =>
                void activating.run(async () => {
                  await api("/api/staff-invite", { method: "POST", body: { code } });
                  await loadAccount();
                  navigate("/admin", { replace: true });
                })
              }
            >
              {activating.busy ? "Activating…" : "Activate my access"}
            </button>
            <p className="muted small">You’re signed in as @{user.username}.</p>
            {activating.error && (
              <p className="error small" role="alert">
                {activating.error}
              </p>
            )}
          </div>
        ) : (
          <a
            className="btn btn-primary btn-block"
            {...linkTo(`/account?next=${encodeURIComponent(`/staff-invite?code=${code}`)}`)}
          >
            Sign in or create an account
          </a>
        )}
      </div>
    </TopLayout>
  );
}
