export function obstacle(index: number, seconds: number): { x: number; z: number };
export function stepPlayer(player: { x: number; z: number; target: { x: number; z: number } | null },
  room: string, elapsed: number, dt: number): 'reset' | 'finish' | undefined;
