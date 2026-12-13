export function roomPath(world: string, room: string): string;
export type RoomEvent =
  | { type: 'chat'; id: string; text: string }
  | { type: 'position'; id: string; x: number; z: number }
  | { type: 'leave' | 'join' | 'welcome'; id: string };
