/**
 * FAKE — temporary. Drives the fake account (lib/account.ts, below its "FAKE" line) from the
 * component sheet, so every account screen can be reviewed without a server. Delete this
 * file (and its section on the component sheet) when the real implementation lands.
 */
import { useState, type ReactNode } from "react";
import { fakeAccount, useAccount } from "@/lib/account";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { useAccountUi } from "./account";

export function FakeAccountPanel() {
  const state = useAccount();
  const ui = useAccountUi();
  const [down, setDown] = useState(fakeAccount.knobs.serverDown);

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 font-ui text-[12px] leading-[18px] text-fg-label">
        Temporary, until the real sign-in exists. Any username works; the password “wrong” fails, and five failures in a minute lock sign-in.
        The counts and the pending changes are read from this database; nothing is uploaded, and nothing is deleted on sign-out.
      </p>
      <Row label="Now">
        <span className="font-ui text-[12px] text-fg tabular-nums">
          {state.status}
          {state.status === "signed-in" &&
            ` · ${state.sync.connection} · ${state.sync.pending} pending · ${state.sync.rejected.length} refused · download ${state.sync.firstDownload === "done" ? "done" : `${Math.round((state.sync.firstDownload.progress ?? 0) * 100)}%`}`}
          {state.status === "expired" && ` · ${state.pending} pending`}
        </span>
      </Row>
      <Row label="Jump to">
        <Button size="sm" onClick={fakeAccount.setGuest}>
          Without an account
        </Button>
        <Button size="sm" onClick={() => fakeAccount.setSignedIn()}>
          Signed in
        </Button>
        <Button size="sm" onClick={() => fakeAccount.setExpired(12)}>
          Session ended · 12 waiting
        </Button>
        <Button size="sm" onClick={() => fakeAccount.setExpired(0)}>
          Session ended · nothing waiting
        </Button>
      </Row>
      <Row label="While signed in">
        <Button size="sm" onClick={() => fakeAccount.addPending(12)}>
          +12 changes
        </Button>
        <Button size="sm" onClick={fakeAccount.addRejected}>
          A refused change
        </Button>
        <Button size="sm" onClick={() => ui.open("sign-out")}>
          Sign out…
        </Button>
      </Row>
      <label className="flex cursor-pointer items-center justify-between gap-6">
        <span className="flex flex-col gap-1">
          <span className="font-ui text-[13px] text-fg">Server unreachable</span>
          <span className="font-ui text-[12px] text-fg-label">Sign-in fails with “can't reach the server”; signed in, the app is “Not connected”.</span>
        </span>
        <Toggle
          checked={down}
          onCheckedChange={(v) => {
            setDown(v);
            fakeAccount.setServerDown(v);
          }}
        />
      </label>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-[120px] font-ui text-[11px] tracking-[.08em] text-fg-label uppercase">{label}</span>
      {children}
    </div>
  );
}
