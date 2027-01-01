import { useEffect, useRef } from "react";
import { AlertTriangle, CheckCircle2, CirclePower, Play, X, XCircle } from "lucide-react";
import type { ScheduleAction, ScheduleItem } from "../../shared/types";
import { actionCommand } from "../format";

export interface ActionResult {
  ok: boolean;
  message: string;
}

interface ConfirmDialogProps {
  item: ScheduleItem;
  action: ScheduleAction;
  busy: boolean;
  result: ActionResult | null;
  onCancel: () => void;
  onConfirm: () => void;
}

const actionLabels = {
  enable: { title: "스케줄을 켤까요?", button: "켜기", retry: "다시 켜기", busy: "켜는 중", failed: "켜지 못했습니다", Icon: CirclePower },
  disable: { title: "스케줄을 끌까요?", button: "끄기", retry: "다시 끄기", busy: "끄는 중", failed: "끄지 못했습니다", Icon: CirclePower },
  run: { title: "지금 실행할까요?", button: "실행", retry: "다시 실행", busy: "실행을 요청하는 중", failed: "실행하지 못했습니다", Icon: Play },
};

const serviceLabels = {
  ...actionLabels,
  enable: { ...actionLabels.enable, title: "서비스를 켤까요?" },
  disable: { ...actionLabels.disable, title: "서비스를 끌까요?" },
};

function note(item: ScheduleItem, action: ScheduleAction): string {
  if (action === "run") return "명령이 즉시 실행됩니다. 완료까지 시간이 걸릴 수 있습니다.";
  if (item.service) {
    return action === "disable"
      ? "지금 멈추고, 컴퓨터를 다시 켜도 켜지지 않습니다. 언제든 다시 켤 수 있습니다."
      : "지금 켜고, 컴퓨터를 켤 때마다 자동으로 켜지게 합니다.";
  }
  return action === "disable"
    ? "다음 실행부터 동작하지 않습니다. 언제든 다시 켤 수 있습니다."
    : "스케줄을 활성화하고 다음 실행을 예약합니다.";
}

// 서버가 명령을 기다리는 최대 시간(src/server/adapters의 timeoutMs). 창에 걸릴 시간을 보이는 데 쓴다.
function maxWaitSeconds(item: ScheduleItem, action: ScheduleAction): number {
  if (item.source === "windows-task") return 30;
  if (item.source === "systemd-user") return 20;
  if (item.source === "cron" && action === "run") return 60;
  return 10;
}

export function ConfirmDialog({ item, action, busy, result, onCancel, onConfirm }: ConfirmDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const config = (item.service ? serviceLabels : actionLabels)[action];
  const done = result?.ok === true;

  useEffect(() => {
    cancelButton.current?.focus();
  }, [result]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
      if (event.key !== "Tab" || !dialog.current) return;
      const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>("button:not(:disabled)"));
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [busy, onCancel]);

  return (
    <div className="modal-layer">
      <button className="modal-scrim" type="button" onClick={busy ? undefined : onCancel} aria-label="닫기" />
      <div ref={dialog} className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <button className="dialog-close" type="button" onClick={onCancel} disabled={busy} aria-label="닫기">
          <X size={18} />
        </button>
        <div className={`confirm-icon action-${action}`}>
          {action === "disable" ? <AlertTriangle size={21} /> : <config.Icon size={21} />}
        </div>
        <h2 id="confirm-title">{config.title}</h2>
        <p><strong>{item.name}</strong>에 아래 작업을 수행합니다.</p>
        <pre><code>{actionCommand(item, action)}</code></pre>
        <div className="confirm-note" aria-live="polite">
          {busy
            ? `${config.busy}입니다. 명령이 끝날 때까지 최대 ${maxWaitSeconds(item, action)}초 걸립니다.`
            : note(item, action)}
        </div>
        {result && (
          <div className={`dialog-result ${result.ok ? "ok" : "failed"}`} role={result.ok ? "status" : "alert"}>
            {result.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
            <div>
              <strong>{result.ok ? "완료했습니다" : config.failed}</strong>
              <p>{result.message}</p>
            </div>
          </div>
        )}
        <div className="dialog-actions">
          <button ref={cancelButton} className="cancel-button" type="button" onClick={onCancel} disabled={busy}>
            {result ? "닫기" : "취소"}
          </button>
          {!done && (
            <button className={`confirm-button action-${action}`} type="button" onClick={onConfirm} disabled={busy}>
              {busy ? `${config.busy}...` : result ? config.retry : config.button}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
