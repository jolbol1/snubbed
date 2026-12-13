export function ballotKey(puzzle: {
  id: string
  type: string
  medium: string
  nominees: { id: string; winner: boolean; hints: [string, string][] }[]
}): string
