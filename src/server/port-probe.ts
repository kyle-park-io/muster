import { connect } from "node:net";

export type PortProbe = (port: number) => Promise<boolean>;

// 127.0.0.1에서 연결을 받는지만 본다. 화면을 요청하면 첫 화면을 만드는 데 몇 초 걸리는 서비스(지원 달력)를 1분마다 일하게 한다.
// 이 컴퓨터 안의 연결이라 1초면 넉넉하다. WSL 미러 모드에서는 닫힌 포트가 거절하지 않고 기다리게 할 때가 있어 제한을 둔다.
const TIMEOUT_MS = 1_000;

let probe: PortProbe = connectOnce;

// 예제 모드는 진짜 포트에 연결하지 않게 이 길을 바꾼다(command.ts의 setCommandRunner와 같다).
export function setPortProbe(next: PortProbe): void {
  probe = next;
}

export function portAnswers(port: number): Promise<boolean> {
  return probe(port);
}

function connectOnce(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const finish = (answers: boolean) => {
      socket.destroy();
      resolve(answers);
    };
    socket.setTimeout(TIMEOUT_MS, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}
