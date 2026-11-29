// 스킬 문장의 <word_group=ID>용어</word_group> 태그 모으기
//
// 사용법 (레포 루트에서):
//   node scripts/extract-word-groups.ts
//
// 입력:  data/characters/{캐릭id}.json
// 출력:  data/word-groups.json (등장 횟수 내림차순)

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'data/characters';
const OUT = 'data/word-groups.json';
const DETAILS = ['skill1_detail', 'skill2_detail', 'ulti_skill_detail'] as const;
const TAG_RE = /<word_group=(\d+)>([\s\S]*?)<\/word_group>/g;

interface SkillDetail {
  name_localkey: string;
  description_localkey: string;
  description_value_list: { description_value?: string[] }[];
}

interface Example {
  character_id: number;
  character: string;
  skill: string;
  sentence: string;
}

interface Group {
  count: number;
  characters: Set<number>;
  terms: Map<string, { count: number; example: Example }>;
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** 태그가 있는 줄. 대상만 적힌 줄("…에게")이면 다음 줄까지. 수치는 Lv10으로 채움 */
function sentenceAt(detail: SkillDetail, index: number): string {
  const text = detail.description_localkey;
  const lines = text.split('\n');
  const i = text.slice(0, index).split('\n').length - 1;
  let sentence = lines[i]!;
  if (/에게\s*$/.test(stripTags(sentence)) && lines[i + 1] !== undefined) sentence += ' ' + lines[i + 1];
  return stripTags(sentence).replace(
    /\{description_value_(\d+)\}/g,
    (placeholder, n: string) => detail.description_value_list[Number(n) - 1]?.description_value?.[9] ?? placeholder,
  );
}

const groups = new Map<number, Group>();
const files = readdirSync(DIR).filter((f) => /^\d+\.json$/.test(f)).sort();

for (const file of files) {
  const c = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
  for (const key of DETAILS) {
    const detail = c[key] as SkillDetail;
    for (const m of detail.description_localkey.matchAll(TAG_RE)) {
      const id = Number(m[1]);
      const term = stripTags(m[2]!);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { count: 0, characters: new Set(), terms: new Map() }));
      group.count++;
      group.characters.add(c.id);
      const found = group.terms.get(term);
      if (found) found.count++;
      else
        group.terms.set(term, {
          count: 1,
          example: { character_id: c.id, character: c.name_localkey, skill: detail.name_localkey, sentence: sentenceAt(detail, m.index) },
        });
    }
  }
}

const result = [...groups]
  .sort(([aId, a], [bId, b]) => b.count - a.count || aId - bId)
  .map(([id, g]) => {
    const terms = [...g.terms].sort(([, a], [, b]) => b.count - a.count);
    return {
      id,
      terms: terms.map(([term, t]) => ({ term, count: t.count })),
      count: g.count,
      character_count: g.characters.size,
      example: terms[0]![1].example, // 가장 많이 쓰인 용어가 처음 나온 곳
    };
  });

writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
console.log(`캐릭 ${files.length}명, word_group ${result.length}개 → ${OUT}`);
