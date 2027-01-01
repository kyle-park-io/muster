import { ChevronRight, ExternalLink } from "lucide-react";
import type { ScheduleAction, ScheduleItem } from "../../shared/types";
import { formatDate, serviceStatus } from "../format";

interface ServiceListProps {
  services: ScheduleItem[];
  onSelect: (item: ScheduleItem) => void;
  onAction: (item: ScheduleItem, action: ScheduleAction) => void;
}

// 계속 켜 두는 서비스. 정해진 시각이 없어 스케줄 표의 「주기」와 「다음 실행」 대신 주소와 켠 시각을 보인다.
export function ServiceList({ services, onSelect, onAction }: ServiceListProps) {
  return (
    <section className="panel services-panel" aria-labelledby="services-heading">
      <div className="panel-heading schedule-heading">
        <h2 id="services-heading">서비스</h2>
        <span className="count-badge">{services.length}</span>
      </div>
      <ul className="service-list">
        {services.map((item) => {
          const status = serviceStatus(item);
          const url = item.service?.url;
          return (
            <li key={item.id}>
              <div className="service-name">
                <strong>{item.name}</strong>
                <small>{item.description}</small>
              </div>
              <span className={`state-badge state-${status.tone}`}><i />{status.text}</span>
              <span className="service-address">
                {url && item.state === "running" ? (
                  <a href={url} target="_blank" rel="noreferrer">{new URL(url).host}<ExternalLink size={12} aria-label="새 탭에서 열기" /></a>
                ) : url ? new URL(url).host : "주소 없음"}
              </span>
              <span className="service-started">{item.state === "running" && item.lastRun ? `${formatDate(item.lastRun)}에 시작됨` : item.schedule}</span>
              <span className="service-actions">
                {item.controllable && (
                  <button
                    className="service-toggle"
                    type="button"
                    onClick={() => onAction(item, item.enabled || item.state !== "paused" ? "disable" : "enable")}
                    aria-label={`${item.name} ${item.enabled || item.state !== "paused" ? "끄기" : "켜기"}`}
                  >
                    {item.enabled || item.state !== "paused" ? "끄기" : "켜기"}
                  </button>
                )}
                <button className="row-action" type="button" onClick={() => onSelect(item)} aria-label={`${item.name} 상세 보기`}>
                  <ChevronRight size={17} />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
