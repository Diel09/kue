import { describe, expect, it } from 'vitest'
import {
  buildSongSlides,
  formatBibleReference,
  hasChords,
  isChordOnlyLine,
  mergeChordLineIntoLyric,
  parseBibleReference,
  parseChordPro,
  parseOpenLyricsXml,
  parseTxtSong,
  splitTextIntoSlides,
  stripChords
} from '@shared/parsers'

describe('ChordPro parser', () => {
  it('parses metadata, sections, and strips chords for audience while keeping stage chords', () => {
    const sample = `
{title: Amazing Grace}
{author: John Newton}
{key: G}
{bpm: 72}
{ccli: 22025}
{comment: Start soft}

{start_of_verse: Verse 1}
[G]Amazing [G7]grace how [C]sweet the [G]sound
That [Em]saved a wretch like [D]me
{end_of_verse}

{soc}
[G]I once was [C]lost but [G]now am found
Was [Em]blind but [D]now I [G]see
{eoc}
`
    const parsed = parseChordPro(sample)
    expect(parsed.title).toBe('Amazing Grace')
    expect(parsed.author).toBe('John Newton')
    expect(parsed.defaultKey).toBe('G')
    expect(parsed.bpm).toBe(72)
    expect(parsed.ccliNumber).toBe('22025')
    expect(parsed.notes).toBe('Start soft')
    expect(parsed.sections).toHaveLength(2)
    expect(parsed.sections[0]?.label).toBe('Verse 1')
    expect(parsed.sections[1]?.label).toBe('Chorus')

    expect(hasChords(parsed.sections[0]!.content)).toBe(true)
    expect(stripChords(parsed.sections[0]!.content)).toBe(
      'Amazing grace how sweet the sound\nThat saved a wretch like me'
    )
    expect(hasChords('No chords here')).toBe(false)
  })
})

describe('OpenLyrics XML parser', () => {
  it('parses properties, verseOrder, chords, and entities', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
  <properties>
    <titles><title>Kukuam Amin Dayaw</title></titles>
    <authors><author>Traditional</author></authors>
    <ccliNo>12345</ccliNo>
    <key>C</key>
    <tempo>68</tempo>
    <verseOrder>v1 c1 v1 c1</verseOrder>
  </properties>
  <lyrics>
    <verse name="v1">
      <lines><chord name="C"/>Kukuam amin dayaw <chord name="Am"/>kinatan-ok<br/>Agyaman &amp; agdayaw</lines>
    </verse>
    <verse name="c1">
      <lines><chord name="F"/>Natan-ok ka Apo<br/><chord name="G"/>Awan pay ti kas kenka</lines>
    </verse>
  </lyrics>
</song>`

    const parsed = parseOpenLyricsXml(xml)
    expect(parsed.title).toBe('Kukuam Amin Dayaw')
    expect(parsed.author).toBe('Traditional')
    expect(parsed.ccliNumber).toBe('12345')
    expect(parsed.defaultKey).toBe('C')
    expect(parsed.bpm).toBe(68)
    expect(parsed.sections).toHaveLength(2)
    expect(parsed.sections[0]?.label).toBe('Verse 1')
    expect(parsed.sections[0]?.content).toContain('[C]Kukuam amin dayaw')
    expect(parsed.sections[0]?.content).toContain('Agyaman & agdayaw')
    expect(parsed.sections[1]?.label).toBe('Chorus 1')
    expect(parsed.arrangementLabels).toEqual(['Verse 1', 'Chorus 1', 'Verse 1', 'Chorus 1'])
  })

  it('throws on invalid XML missing <song> root', () => {
    expect(() => parseOpenLyricsXml('<xml><bad/></xml>')).toThrow()
  })
})

describe('Plain TXT and chord-over-lyric parser', () => {
  it('parses Ilokano section headers and merges chord-over-lyric lines', () => {
    const sample = `Title: Oh Apo Agyamanak
Key: D

Bersikulo 1
D            Bm
Oh Apo agyamanak kenka
G            A
Iti amin a bendisyon

Koro
D            A
Dayawen ka itag-ay ka
Bm           G
Ti amin a tiempo
`
    expect(isChordOnlyLine('D            Bm')).toBe(true)
    expect(isChordOnlyLine('Oh Apo agyamanak kenka')).toBe(false)
    expect(mergeChordLineIntoLyric('C    Am', 'Test line')).toContain('[C]')

    const parsed = parseTxtSong(sample)
    expect(parsed.title).toBe('Oh Apo Agyamanak')
    expect(parsed.defaultKey).toBe('D')
    expect(parsed.sections).toHaveLength(2)
    expect(parsed.sections[0]?.label).toBe('Verse 1')
    expect(parsed.sections[1]?.label).toBe('Chorus')
    expect(hasChords(parsed.sections[0]!.content)).toBe(true)
    expect(stripChords(parsed.sections[0]!.content)).toContain('Oh Apo agyamanak kenka')
  })
})

describe('Slide splitter & arrangement builder', () => {
  it('splits long sections and builds repeated arrangement slides with stageText', () => {
    const lines = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'].join('\n')
    expect(splitTextIntoSlides(lines, { maxLinesPerSlide: 4 })).toEqual([
      'L1\nL2\nL3\nL4',
      'L5\nL6'
    ])

    const slides = buildSongSlides(
      { id: 's1', title: 'Test', notes: 'Play slow', defaultThemeId: null },
      [
        { id: 'v1', songId: 's1', label: 'Verse 1', content: '[C]Line 1\n[G]Line 2', sortOrder: 0 },
        { id: 'c1', songId: 's1', label: 'Chorus', content: 'Plain chorus', sortOrder: 1 }
      ],
      { id: 'a1', songId: 's1', name: 'Live', sectionOrder: ['v1', 'c1', 'v1'] },
      { maxLinesPerSlide: 4 }
    )

    expect(slides).toHaveLength(3)
    expect(slides[0]?.text).toBe('Line 1\nLine 2')
    expect(slides[0]?.stageText).toBe('[C]Line 1\n[G]Line 2')
    expect(slides[1]?.text).toBe('Plain chorus')
    expect(slides[1]?.stageText).toBeUndefined()
    expect(slides[2]?.label).toBe('Verse 1')
  })
})

describe('Bible reference parser', () => {
  it('parses English and Ilokano references accurately', () => {
    expect(parseBibleReference('jn 3:16')).toEqual({
      book: 'John',
      chapter: 3,
      startVerse: 16,
      endVerse: undefined
    })
    expect(parseBibleReference('jn 3:16-18')).toEqual({
      book: 'John',
      chapter: 3,
      startVerse: 16,
      endVerse: 18
    })
    expect(parseBibleReference('1 cor 13:4-7')).toEqual({
      book: '1 Corinthians',
      chapter: 13,
      startVerse: 4,
      endVerse: 7
    })
    expect(parseBibleReference('ps 23')).toEqual({
      book: 'Psalms',
      chapter: 23,
      startVerse: undefined,
      endVerse: undefined
    })
    expect(parseBibleReference('juan 3:16-18')).toEqual({
      book: 'John',
      chapter: 3,
      startVerse: 16,
      endVerse: 18
    })
    expect(parseBibleReference('salmo 23')).toEqual({
      book: 'Psalms',
      chapter: 23,
      startVerse: undefined,
      endVerse: undefined
    })
    expect(formatBibleReference('John', 3, 16, 18)).toBe('John 3:16-18')
    expect(formatBibleReference('Psalms', 23)).toBe('Psalms 23')
  })

  it('rejects invalid or reversed references', () => {
    expect(parseBibleReference('')).toBeNull()
    expect(parseBibleReference('not a reference')).toBeNull()
    expect(parseBibleReference('jn 0:1')).toBeNull()
    expect(parseBibleReference('jn 3:18-16')).toBeNull()
  })
})
