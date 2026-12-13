// テスト用の一問一答（作った文。本の内容は使わない）
import { writeFileSync } from 'node:fs';
const regs = ['cn', 'we', 'wa', 'sa', 'ee', 'am'];
const items = [];
for (let i = 0; i < 80; i++) {
  const ch = 1 + (i % 5), y = -500 + i * 30, r = regs[i % regs.length];
  items.push({
    id: `t-${String(i + 1).padStart(3, '0')}`, ch, sec: `${ch} テストの節`,
    q: `${y < 0 ? `前${-y}` : y}年ごろ、【テスト王国${i + 1}】が〈テスト${i + 1}世〉のもとで栄えた。`,
    y, yq: 3, r: [r], st: i % 4, n: ['◆テスト用の補足。'], src: 'テスト大', p: 10 + i
  });
}
const raw = { format: 'yokogushi-ichimon', version: 2, title: 'テスト一問一答', chapters: [1, 2, 3, 4, 5].map(n => ({ n, title: `第${n}章` })), items };
writeFileSync(process.argv[2], JSON.stringify(raw));
console.log(items.length);
