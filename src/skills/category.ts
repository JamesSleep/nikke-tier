// 효과 → 분류
import { BUCKET_CATEGORY } from './schema.ts';
import type { Category, Effect, Target } from './schema.ts';

export function categoryOf(effect: Effect, target: Target): Category {
  switch (effect.kind) {
    case 'buff':
      return BUCKET_CATEGORY[effect.bucket];
    case 'damage':
    case 'weaponChange':
    case 'modify':
      return '데미지 버킷';
    case 'fixChargeTime':
    case 'burstStep':
      return '사이클';
    case 'instant':
      return effect.stat === '회복' || effect.stat === '보호막' ? '딜 무관' : '사이클';
    case 'status':
      switch (effect.name) {
        case '관통 특화': // 파츠·관통 딜에 영향
          return '데미지 버킷';
        case '장탄 수 무한':
        case '차지 속도 증가 효과 면역':
        case '차지 속도 감소 효과 면역':
          return '사이클';
        case '기절': // 아군 기절은 발사가 멈춤. 적 기절은 딜과 무관
          return target.scope === '적' ? '딜 무관' : '사이클';
        case '불굴':
        case '무적':
        case '도발':
          return '딜 무관';
      }
  }
}
