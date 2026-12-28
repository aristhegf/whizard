import { PEOPLE_STEP, proPrice, type CheckoutResponse, type PlanCurrency } from "@whizard/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, useAccount } from "../account";
import { linkTo, navigate } from "../router";
import { Icon } from "./Icon";

const money = (amount: number, currency: PlanCurrency) =>
  `${currency === "NGN" ? "₦" : "$"}${amount.toLocaleString("en-US")}`;

function guessCurrency(): PlanCurrency {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz?.includes("Lagos")) return "NGN";
  } catch {
    // Fallback to USD
  }
  return "USD";
}

/**
 * The prompt a free player sees on pressing something that's for Pro: what it is, that it comes
 * with a subscription, and the way to the plans.
 */
export function ProDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="s-dialog pro-dialog"
      aria-labelledby="pro-gate-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <span className="pro-dialog-crown" aria-hidden="true">
        <Icon name="crown" size={26} fill />
      </span>
      <h2 id="pro-gate-title">{title}</h2>
      <p>{children}</p>
      <div className="s-actions">
        <a className="s-btn gold big" {...linkTo("/pricing")}>
          Subscribe to Pro
        </a>
        <button type="button" className="s-btn" onClick={onClose}>
          Not now
        </button>
      </div>
    </dialog>
  );
}

/**
 * Seamless in-room Pro upgrade popup: launches Bachs checkout directly and returns the player
 * straight back to `returnTo` (e.g. their current room) with all Pro features unlocked.
 */
export function ProCheckoutDialog({
  title,
  children,
  returnTo,
  onClose,
}: {
  title: string;
  children: ReactNode;
  /** Relative path to return to after payment (defaults to current pathname). */
  returnTo?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const [currency, setCurrency] = useState<PlanCurrency>(guessCurrency);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    fetch("/api/geo")
      .then((res) => (res.ok ? (res.json() as Promise<{ currency?: PlanCurrency }>) : null))
      .then((data) => {
        if (data?.currency === "NGN" || data?.currency === "USD") setCurrency(data.currency);
      })
      .catch(() => {
        // Keep guessed currency
      });
  }, []);

  const target =
    returnTo ?? (typeof window !== "undefined" ? window.location.pathname : "/pricing");

  const subscribe = async () => {
    if (!user) {
      const next = `${target}${target.includes("?") ? "&" : "?"}upgrade=pro`;
      onClose();
      navigate(`/account?next=${encodeURIComponent(next)}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<CheckoutResponse>("/api/payments/bachs/checkout", {
        method: "POST",
        body: { currency, people: PEOPLE_STEP, returnTo: target },
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      } else {
        throw new Error("Checkout URL was not received.");
      }
    } catch (err: unknown) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Could not start checkout. Please try again.");
    }
  };

  return (
    <dialog
      ref={dialog}
      className="s-dialog pro-dialog"
      aria-labelledby="pro-checkout-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <span className="pro-dialog-crown" aria-hidden="true">
        <Icon name="crown" size={26} fill />
      </span>
      <h2 id="pro-checkout-title">{title}</h2>
      <p>{children}</p>
      <div className="pro-checkout-meta">
        <span className="pro-checkout-price">
          <strong>{money(proPrice(PEOPLE_STEP, currency), currency)}</strong>
          <span>/month · up to {PEOPLE_STEP} players</span>
        </span>
        <span className="pro-checkout-currency" role="group" aria-label="Currency">
          <button
            type="button"
            className={currency === "NGN" ? "active" : ""}
            onClick={() => setCurrency("NGN")}
          >
            ₦
          </button>
          <button
            type="button"
            className={currency === "USD" ? "active" : ""}
            onClick={() => setCurrency("USD")}
          >
            $
          </button>
        </span>
      </div>
      {!user && (
        <p className="pro-checkout-note">
          Sign in first to link Pro to your account — you’ll come straight back here to finish.
        </p>
      )}
      {error && (
        <p className="pro-checkout-error" role="alert">
          {error}
        </p>
      )}
      <div className="s-actions">
        <button
          type="button"
          className="s-btn gold big"
          disabled={busy}
          onClick={() => void subscribe()}
        >
          {busy ? "Opening checkout…" : user ? "Subscribe to Pro" : "Sign in & Subscribe"}
        </button>
        <button type="button" className="s-btn" disabled={busy} onClick={onClose}>
          Not now
        </button>
      </div>
      <p className="pro-checkout-more">
        <a
          {...linkTo("/pricing")}
          onClick={(event) => {
            onClose();
            linkTo("/pricing").onClick(event);
          }}
        >
          Compare all plans
        </a>
      </p>
    </dialog>
  );
}
