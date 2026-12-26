import { MotionConfig } from "motion/react";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { loadAccount } from "./account";
import { App } from "./App";
import { usePrefersStill } from "./display";
import { leaveLater, leaveOldAddress } from "./moving";
import { ConfirmProvider } from "./ui/ConfirmDialog";
import { ToastProvider } from "./ui/toast";
import "./styles.css";
import "./styles/tailwind.css";

/** Keeps the motion components still, or not, as `display.ts` says. */
function Motion({ children }: { children: ReactNode }) {
  const still = usePrefersStill();
  return <MotionConfig reducedMotion={still ? "always" : "never"}>{children}</MotionConfig>;
}

if (!(await leaveOldAddress())) {
  leaveLater();
  void loadAccount();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Motion>
        <ToastProvider>
          <ConfirmProvider>
            <App />
          </ConfirmProvider>
        </ToastProvider>
      </Motion>
    </StrictMode>,
  );
}
