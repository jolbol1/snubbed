import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useDebouncedValue } from '@tanstack/react-pacer/debouncer'
import { Button } from '@ui-sdk/react/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from '@ui-sdk/react/combobox'
import type { PublicPuzzle } from '../game/rules'
import { searchOptions } from '../queries'

export function askFor(p: Pick<PublicPuzzle, 'type' | 'medium' | 'category'>) {
  if (p.type === 'song') return 'a song'
  if (p.type === 'director') return 'a director'
  if (p.type === 'work') return p.medium === 'tv' ? 'a show' : 'a film'
  return /Actress/.test(p.category) ? 'an actress' : 'an actor'
}

export function GuessForm({
  puzzle,
  guessed,
  pending,
  onGuess,
}: {
  puzzle: PublicPuzzle
  guessed: string[]
  pending: boolean
  onGuess: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [labels] = useState(() => new Map<string, string>())
  const [debounced] = useDebouncedValue(query, { wait: 120 })
  const search = useQuery(searchOptions(puzzle.type, debounced))
  const names = (search.data ?? []).filter((n) => !guessed.includes(n.value))
  for (const n of names) labels.set(n.value, n.label)
  const label = `Guess ${askFor(puzzle)}`

  const submit = () => {
    if (!picked || pending) return
    onGuess(picked)
    setPicked(null)
    setQuery('')
  }

  return (
    <form
      className="guess"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Combobox
        items={names}
        filter={false}
        autoHighlight
        value={picked}
        onValueChange={(next) => setPicked(next as string | null)}
        query={query}
        onQueryChange={setQuery}
        itemToLabel={(id) => labels.get(id) ?? id}
      >
        <ComboboxLabel className="guess-label">{label}</ComboboxLabel>
        <ComboboxInput className="guess-input" placeholder={puzzle.type === 'actor' || puzzle.type === 'director' ? 'Start typing a name' : 'Start typing a title'} autoComplete="off" spellCheck={false} />
        <ComboboxContent className="guess-list">
          <ComboboxEmpty>
            {query.trim().length < 2
              ? 'Type two letters or more.'
              : search.isFetching || debounced !== query
                ? 'Checking the guest list…'
                : 'Not on the guest list. That won’t cost you a miss.'}
          </ComboboxEmpty>
          <ComboboxList>
            {names.map((item) => (
              <ComboboxItem key={item.value} value={item.value} label={item.label}>
                {item.label}
              </ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <Button type="submit" className="btn btn-main" disabled={!picked || pending} focusableWhenDisabled>
        Guess
      </Button>
    </form>
  )
}
