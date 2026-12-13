const letters = text => text.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// Apply the same editorial rules to cached catalogues and fresh imports.
export function editHints(puzzles) {
  for (const puzzle of puzzles) {
    for (const nominee of puzzle.nominees) {
      const name = letters(nominee.name)
      const first = letters(nominee.name.split(/\s/)[0])
      nominee.hints = nominee.hints.filter(([key, value]) => {
        if (puzzle.type !== 'song' || key !== 'work') return true
        return letters(value).replace(/ing$/, 'in') !== name.replace(/ing$/, 'in')
      }).map(([key, value]) => key === 'role' && letters(value) === first
        ? [key, 'a character who shares the performer’s first name']
        : [key, value])
      if (nominee.hints.length === 1 && nominee.hints[0][0] === 'letters' && name.length >= 4) {
        const ending = [...nominee.name].filter(c => /[\p{L}\p{N}]/u.test(c)).at(-1)
        nominee.hints.unshift(['ending', ending.toUpperCase()])
      }
    }
  }
  return puzzles
}
