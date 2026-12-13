import type {Scene} from 'three';
export function liveScenery(scene: Scene): {apply(release: unknown): void; tick(): void};
