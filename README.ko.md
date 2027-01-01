[English](README.md) | **한국어**

# Muster

로컬 컴퓨터에서 반복 실행되는 작업을 한곳에서 살펴보고 제어하는 대시보드입니다.
Windows, WSL, macOS, Linux를 구분해 현재 실행 환경을 표시합니다.
WSL에서 실행하면 Windows Task Scheduler와 WSL 내부의 systemd 및 cron을 함께 조회합니다.
환경 필터와 소스 필터를 따로 제공하므로 `Windows · Codex`와 `WSL · Codex`처럼
같은 에이전트도 실행 환경별로 구분할 수 있습니다.

## 현재 지원 범위

| 소스 | 조회 | 켜기와 끄기 | 지금 실행 | 로그 |
| --- | --- | --- | --- | --- |
| Windows Task Scheduler | 지원 | 사용자 소유 작업 | 사용자 소유 작업 | 준비 중 |
| 사용자 systemd timer | 지원 | 지원 | 지원 | 지원 |
| 시스템 systemd timer | 지원 | 조회 전용 | 조회 전용 | 지원 |
| 상시 실행 systemd 사용자 서비스 | 지원 | 지원 | 해당 없음 | 지원 |
| 사용자 crontab | 지원 | 지원 | 지원 | 별도 표준 로그 없음 |
| Codex 자동화 | Windows와 현재 환경의 로컬 파일 감지 | 조회 전용 | 조회 전용 | 준비 중 |
| Claude 예약 작업 | Windows와 현재 환경의 설치 상태 감지 | 조회 전용 | 조회 전용 | 준비 중 |

시스템 범위의 제어는 관리자 권한 처리가 필요하므로 현재 읽기 전용입니다. Codex와
Claude의 로컬 저장 형식도 공개된 제어 계약이 확인된 범위에서만 읽습니다.

## 시작하기

실제 스케줄러 없이 예제 데이터로 화면을 보려면 `script/server`를 실행하고 `http://127.0.0.1:4331`을
엽니다. `script/server --empty`는 모든 소스에 등록된 작업이 없는 상태를, `script/server --failing`은 어느
소스도 읽지 못한 상태를 보입니다. 예제 모드는 systemctl, crontab, powershell.exe를 부르지 않고, 켜기와 끄기와
지금 실행은 `.work/examples/store.json`만 바꿉니다.

Node.js 24 이상을 권장합니다.

```bash
pnpm install
pnpm dev
```

브라우저에서 `http://127.0.0.1:4317`을 엽니다. 로컬 API는
`http://127.0.0.1:4318`에서 실행됩니다.

프로덕션 빌드와 실행은 다음과 같습니다.

```bash
pnpm build
pnpm start
```

### 상시 실행

`pnpm start`는 터미널을 닫으면 멈춥니다. 다른 도구가 로컬 API를 읽을 수 있게 계속 실행하려면(kyle-dev-portal이
15분마다 읽습니다) 사용자 systemd 서비스로 설치합니다.

```bash
deploy/install-user-service.sh
```

스크립트는 의존성을 설치하고 클라이언트를 빌드한 뒤, `PATH`에서 찾은 `node`와 `powershell.exe` 폴더를 넣어
`~/.config/systemd/user/muster.service`를 쓰고 시작합니다. 마지막 세션을 닫아도 서비스가 계속 실행되도록
linger(`loginctl enable-linger`)도 켭니다. 비밀번호가 필요하면 실행할 `sudo` 명령을 출력합니다. `git pull` 뒤에는
스크립트를 다시 실행합니다. 지우려면 `systemctl --user disable --now muster.service`를 실행하고 유닛 파일을 지웁니다.

## 구조

`src/` 아래 모든 폴더와, 단순 설정이 아닌 맨 위 파일을 적었습니다. 경로는 저장소 루트에서 셉니다.

| 경로 | 설명 |
|---|---|
| [`src/`](src/) | 모든 소스 코드 |
| &nbsp;&nbsp;&nbsp;&nbsp;[`client/`](src/client/) | 브라우저 대시보드(React). App.tsx가 최상위이고 main.tsx가 화면에 붙인다 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;[`components/`](src/client/components/) | 화면 부품. Header, Summary, SourceStrip, ScheduleTable, Timeline, DetailPanel, ConfirmDialog, BrandMark. ConfirmDialog, DetailPanel, ScheduleTable, SourceStrip, Summary는 테스트가 있다 |
| &nbsp;&nbsp;&nbsp;&nbsp;[`server/`](src/server/) | 127.0.0.1에서 도는 로컬 API(Fastify). 작업 목록을 읽고 제어한다 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;[`adapters/`](src/server/adapters/) | 소스마다 어댑터 하나. systemd, cron, Windows 작업 스케줄러, Codex와 Claude 스케줄. 공통 인터페이스는 types.ts |
| &nbsp;&nbsp;&nbsp;&nbsp;[`shared/`](src/shared/) | 클라이언트와 서버가 함께 쓰는 요청과 응답 타입(types.ts) |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;[`examples/`](src/server/examples/) | `script/server`의 예제 모드. 예제 저장소(store.ts), systemctl, crontab, powershell.exe 대신 답하는 가짜 실행기(runner.ts), 화면 상태를 모두 만드는지 보는 시험 |
| [`deploy/`](deploy/) | 로컬 API를 사용자 systemd 서비스로 실행하는 `install-user-service.sh` |
| [`public/`](public/) | 파비콘, 앱 아이콘, 웹 매니페스트. kyle-design-systems `brand/kyle-mark/icons/`의 사본이다(그 리포지토리 결정 0013). Vite가 `dist/client/` 맨 위로 복사한다 |
| [`script/`](script/) | `setup`은 빌드하고 `.work/examples/`에 예제 저장소를 쓰고, `server`는 그 저장소로 127.0.0.1:4331에서 Muster를 실행한다 |
| [`index.html`](index.html) | Vite가 읽어 클라이언트를 붙이는 페이지 틀 |
| [`vite.config.ts`](vite.config.ts) | Vite 설정. 개발 서버 4317번 포트, /api는 4318번 로컬 API로 넘기고, 클라이언트 빌드는 dist/client로 낸다 |

`*.test.ts`와 `*.test.tsx` 파일은 시험하는 코드 옆에 두며 `pnpm test`로 돕니다.

## 안전 장치

- 서버는 `127.0.0.1`에만 바인딩됩니다.
- 상태 변경 API는 JSON 요청과 로컬 Origin만 허용합니다.
- 사용자 systemd timer에만 `enable --now`, `disable --now`, `start`를 실행합니다.
- 계속 켜 두는 서비스에는 `enable --now`와 `disable --now`도 실행합니다. 사람이 `~/.config/systemd/` 아래에 설치했고,
  타이머가 부르지 않고, `oneshot`이 아닌 유닛만입니다. 나머지 서비스는 거절합니다. `muster.service`는 끄면 다시 켤 길도
  사라지므로 끄지 않습니다.
- 서비스의 주소는 유닛의 `Description`(예: `(127.0.0.1:4318)`)에서 읽고, 그 포트에 TCP 연결만 합니다. 화면을 요청하지
  않습니다.
- Windows에서는 현재 사용자 소유의 일반 작업만 제어합니다.
- Microsoft와 시스템 Windows 작업은 조회 전용입니다.
- cron 항목을 끌 때는 원본 행을 인코딩한 Muster 표식으로 보존합니다.
- 모든 상태 변경은 대상과 실제 작업을 보여주는 확인창을 거칩니다.
- 시스템 systemd timer와 에이전트 스케줄은 현재 조회 전용입니다.

## 명령

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

프론트엔드는 React, Vite, TypeScript, Tailwind CSS를 사용합니다. 로컬 API는
Fastify와 소스별 어댑터로 구성했습니다. 본문은 Pretendard Variable, 명령과 시간은
Geist Mono로 표시합니다.

## 라이선스

읽기 위해 공개한 리포지토리입니다. 모든 권리는 Kyle Park에게 있습니다.
