/** Seeded generator of diagrams, so a failure names the seed that reproduces it. */
export function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (low: number, high: number) => low + Math.floor(next() * (high - low + 1));
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
  return { next, int, pick };
}

const TITLES = ["注文 API", "支払いキュー", "在庫", "Web", "同じ話題の繰り返しを抑える", "`script.notify_house`", "Build and publish", "監視・通知", "認証サーバー（社内）"];
const SUBS = ["", "Next.js", "カードの与信と請求", "`POST /orders`", "遅延・エラー率", "retries up to three times", "重さ・話題・本文・届ける相手を受け取る"];
const LABELS = ["", "", "", "受付済み", "retry", "結果の Webhook", "`201 Created`", "受付済み\\n後で確定", "一\\n二\\n三"];
const FORMS = ["", "", "", " [decision]", " [store]", " [person]", " [pill]"];
const ROLES = ["", "", " @main", " @ok", " @warn", " @bad", " @ext", " @mute"];

export function randomFlow(seed: number): string {
  const { int, pick, next } = random(seed);
  const out = [`title ${pick(TITLES)}`];
  if (next() < 0.2) out.push("lead 詳しくは `https://example.com/docs/payments/retry.html`");
  const lanes: string[][] = [];
  for (let i = 0, count = int(2, 5); i < count; i++) {
    if (next() < 0.35) out.push(`zone ${pick(["VPC", "社内ネットワーク", "本番環境\\n`ap-northeast-1`"])}`);
    else if (next() < 0.3) out.push("zone");
    out.push(`lane ${pick(["", "受付", "非同期の処理", "Storage | 保存先と索引", "Infrastructure", "とても長いレーンの見出しです | そして長い説明がここに続きます", "DB | `db.internal.example.com`"])}${next() < 0.3 ? " ~" : ""}`);
    lanes.push([]);
    for (let j = 0, size = int(1, 5); j < size; j++) {
      if (next() < 0.15) out.push(`  group ${pick(["ECS", "本番クラスタの中", "本番\\nクラスタ"])}`);
      else if (next() < 0.1) out.push("  group");
      const id = `n${i}_${j}`;
      const sub = pick(SUBS);
      lanes[i].push(id);
      out.push(`  ${id} ${pick(TITLES)}${sub ? ` ${next() < 0.3 ? "||" : "|"} ${sub}` : ""}${pick(FORMS)}${pick(ROLES)}${next() < 0.2 ? " ~" : ""}`);
    }
  }
  const seen = new Set<string>();
  for (let i = 0, count = int(1, 12); i < count; i++) {
    const from = int(0, lanes.length - 1);
    const to = next() < 0.3 ? from : (from + int(1, lanes.length - 1)) % lanes.length;
    const [a, b] = [pick(lanes[from]), pick(lanes[to])];
    const pair = `${a} -> ${b}`;
    if (a === b || seen.has(pair)) continue;
    seen.add(pair);
    const label = pick(LABELS);
    out.push(`edge ${pair}${pick(ROLES)}${next() < 0.2 ? " ~" : ""}${label ? ` : ${label}` : ""}`);
  }
  if (next() < 0.5) out.push(`legend ${pick([...TITLES, "`payment.subscription.renewal.completed.v2`"])} ~`);
  return out.join("\n");
}

export function randomSequence(seed: number): string {
  const { int, pick, next } = random(seed);
  const count = int(1, 5);
  const out = ["title 順に届く", ...(next() < 0.2 ? ["lead `GET /api/v1/organizations/{org}/repositories/{repo}/pulls`"] : [])];
  for (let i = 0; i < count; i++) out.push(`actor a${i} ${pick(TITLES)}${pick(ROLES)}`);
  for (let i = 0, size = int(1, 10); i < size; i++) {
    if (next() < 0.2) out.push(`when ${pick(["", "期限切れ・使用済み", "the token is still valid and has not been used", "一\\n二"])}`);
    out.push(`msg a${int(0, count - 1)} -> a${int(0, count - 1)}${pick(ROLES)}${next() < 0.3 ? " ~" : ""} : ${pick([...TITLES, ...SUBS.slice(1)])}`);
  }
  return out.join("\n");
}
