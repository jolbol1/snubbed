import { useEffect, useRef, useState } from 'react'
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
import { fold } from '../game/search'
import { searchOptions } from '../queries'
import { Icon } from './art'

export function askFor(p: Pick<PublicPuzzle, 'type' | 'medium' | 'category'>) {
  if (p.type === 'song') return 'a nominated song'
  if (p.type === 'director') return 'a nominated director'
  if (p.type === 'work') return p.medium === 'tv' ? 'a nominated show' : 'a nominated film'
  return /Actress/.test(p.category) ? 'a nominated actress' : 'a nominated actor'
}

export function GuessForm({
  puzzle,
  guessed,
  pending,
  onGuess,
  onTyping,
}: {
  puzzle: PublicPuzzle
  guessed: string[]
  pending: boolean
  onGuess: (id: string) => Promise<unknown>
  onTyping: (typing: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const highlighted = useRef<string | null>(null)
  const queued = useRef<string | null>(null)
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [labels] = useState(() => new Map<string, string>())
  const [debounced] = useDebouncedValue(query, { wait: 120 })
  const search = useQuery(searchOptions(puzzle.type, puzzle.medium, debounced))
  const normalized = fold(query)
  const short = normalized.length < 2
  const waiting = !short && (fold(debounced) !== normalized || search.isFetching)
  const matches = !short && !waiting ? search.data ?? [] : []
  const names = matches.filter((n) => !guessed.includes(n.value))
  const exact = names.filter(n => fold(n.label) === normalized)
  for (const n of names) labels.set(n.value, n.label)
  const label = `Guess ${askFor(puzzle)}`
  const placeholder = puzzle.type === 'work'
    ? puzzle.medium === 'tv' ? 'Enter a show title…' : 'Enter a film title…'
    : puzzle.type === 'song' ? 'Enter a song title…' : 'Name a nominee…'

  const submit = (exactOnly = false) => {
    if (pending) return
    if (waiting && !picked) {
      queued.current = query
      setOpen(true)
      return
    }
    queued.current = null
    // A name typed out in full counts without choosing it from the list.
    const candidates = exact.length || exactOnly || matches.some(n => fold(n.label) === normalized) ? exact : names
    const id = picked ?? (candidates.length === 1 ? candidates[0].value : null)
    if (short || !id || guessed.includes(id)) {
      if (search.isError) search.refetch()
      input.current?.focus()
      setOpen(true)
      return
    }
    onGuess(id).catch(() => {
      // It didn't go through, so put it back ready to send again, unless something else has been typed.
      if (input.current?.value) return
      setQuery(labels.get(id) ?? '')
      setPicked(id)
    })
    highlighted.current = null
    setOpen(false)
    setPicked(null)
    setQuery('')
  }

  useEffect(() => {
    if (queued.current === null) return
    if (pending || queued.current !== query || search.isError) queued.current = null
    else if (!waiting) submit(true)
  })

  return (
    <form
      className="guess"
      onFocus={() => onTyping(true)}
      onCompositionStart={() => { queued.current = null }}
      onKeyDownCapture={event => {
        if (event.target !== input.current || event.nativeEvent.isComposing) return
        if (['ArrowDown', 'ArrowUp', 'Escape'].includes(event.key)) queued.current = null
        if (event.key !== 'Enter') return
        if (!waiting && (exact.length !== 1 || (open && highlighted.current && highlighted.current !== exact[0].value))) return
        event.preventDefault()
        event.stopPropagation()
        submit(true)
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) queued.current = null
        onTyping(false)
      }}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Combobox
        items={names}
        status={waiting ? 'loading' : !short && search.isError ? 'error' : 'idle'}
        filter={false}
        autoHighlight
        onHighlight={value => { highlighted.current = value }}
        value={picked}
        onValueChange={(next) => setPicked(next as string | null)}
        open={open}
        onOpenChange={setOpen}
        query={query}
        onQueryChange={(next, { reason }) => {
          // Closing the list without choosing would otherwise wipe what's been typed.
          if (!next && !picked && ['outside-press', 'focus-out', 'window-blur'].includes(reason)) return
          queued.current = null
          setQuery(next)
          if (picked && next !== labels.get(picked)) setPicked(null)
        }}
        itemToLabel={(id) => labels.get(id) ?? id}
      >
        <ComboboxLabel className="sr-only">{label}</ComboboxLabel>
        <div className="search">
          <Icon name="search" />
          <ComboboxInput ref={input} className="guess-input" placeholder={placeholder} autoComplete="off" autoCorrect="off" autoCapitalize="off" enterKeyHint="go" maxLength={80} spellCheck={false} />
        </div>
        <ComboboxContent className="guess-list">
          <ComboboxEmpty>
            {short
              ? 'Type two letters or more.'
              : matches.length
                ? 'You’ve already guessed that one.'
                : waiting
                  ? 'Checking the guest list…'
                  : search.isError
                    ? 'Couldn’t check the guest list. Check your connection.'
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
      {/* Keeping focus in the input keeps a phone's keyboard up between guesses. */}
      <Button type="submit" className="btn btn-main" disabled={pending} focusableWhenDisabled onMouseDown={(event) => event.preventDefault()}>
        Guess <Icon name="arrow" />
      </Button>
    </form>
  )
}
