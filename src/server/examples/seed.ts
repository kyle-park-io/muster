// script/setup이 부르는 예제 저장소 만들기 명령.
//   tsx src/server/examples/seed.ts <폴더> [examples|empty|failing]
import { seedExamples, type ExampleKind } from "./store.js";

const [dir, kindArg = "examples"] = process.argv.slice(2);
const kinds: ExampleKind[] = ["examples", "empty", "failing"];
if (!dir || !kinds.includes(kindArg as ExampleKind)) {
  console.error("사용법: tsx src/server/examples/seed.ts <폴더> [examples|empty|failing]");
  process.exit(2);
}
try {
  const store = seedExamples(dir, kindArg as ExampleKind);
  const windows = store.windows.tasks.length;
  const user = store.systemd.user.length;
  const system = store.systemd.system.length;
  console.log(`${dir}에 예제(${kindArg})를 넣었습니다: 사용자 timer ${user}개, 시스템 timer ${system}개, Windows 작업 ${windows}개.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
