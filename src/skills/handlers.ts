// 고유 메커니즘이 몰린 니케의 전용 핸들러 (custom handler 훅). 지금은 구조만 있고 구현은 보류
import type { Effect, Trigger } from './schema.ts';

export interface CustomHandler {
  characterId: number;
  /** 이 핸들러가 맡는 효과 줄 번호 (초안의 unsupported 줄) */
  handles: number[];
  /** 시뮬 이벤트를 받아 적용할 효과를 돌려줌. 없으면 미구현 → "고유 메커니즘 미반영" */
  onEvent?: (event: Trigger) => Effect[];
}

export const CUSTOM_HANDLERS: Record<string, CustomHandler> = {
  /** 라피 : 레드 후드: 저지 부위 대미지, 우월 판정 변경, 부착형 유탄 */
  'rapi-red-hood': { characterId: 201601, handles: [6, 7, 8, 10, 16, 17] },
};
