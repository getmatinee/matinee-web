// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// How folders and files are named, with one example tree and the rules for each kind of library

import { useState } from 'react'
import { FiFile, FiFolder } from 'react-icons/fi'
import { PagedDialog } from '@/components/ui/PagedDialog'
import { useTranslation } from '@/lib/i18n'

type Translate = ReturnType<typeof useTranslation>['t']

// Depth, name and meaning. A name ending in a slash is a folder
type Line = [depth: number, name: string, meaning?: string]

interface Topic {
  id: string
  label: string
  tree: Line[]
  rules: string[]
}

function topics(t: Translate): Topic[] {
  const help = (key: string) => t(`scanner.help.${key}`)
  const season = help('series.seasonFolder')
  const episode = (number: string) => t('seriesDetail.episodeNumber', { number })
  const cover = help('cover')
  return [
    {
      id: 'movies',
      label: t('mediaType.movies'),
      tree: [
        [0, 'Inception (2010)/'],
        [1, 'Inception (2010).mkv', help('movies.file')],
        [1, 'Inception (2010).de.srt', help('movies.subtitles')],
        [1, 'Inception (2010)-trailer.mkv', help('movies.trailer')],
        [1, 'poster.jpg', cover],
      ],
      rules: [help('movies.titleRule'), help('movies.idRule'), help('movies.sampleRule')],
    },
    {
      id: 'series',
      label: t('mediaType.seriesPlural'),
      tree: [
        [0, 'Dark (2017)/', help('series.folder')],
        [1, `${season}/`, help('series.season')],
        [2, 'Dark - S01E01.mkv', episode('1')],
        [2, 'Dark - S01E02-E03.mkv', help('series.twoEpisodes')],
        [1, 'Specials/', t('seriesDetail.seasonNumber', { number: '0' })],
        [1, 'poster.jpg', cover],
      ],
      rules: [help('series.episodeRule'), help('series.flatRule'), help('series.duplicateRule')],
    },
    {
      id: 'documentaries',
      label: t('mediaType.documentaries'),
      tree: [
        [0, 'Free Solo (2018)/', t('mediaType.movie')],
        [1, 'Free Solo (2018).mkv'],
        [0, 'Planet Earth (2006)/', t('mediaType.series')],
        [1, `${season}/`],
        [2, 'Planet Earth - S01E01.mkv', episode('1')],
      ],
      rules: [help('documentaries.seriesRule'), help('documentaries.reviewRule')],
    },
    {
      id: 'music',
      label: t('mediaType.music'),
      tree: [
        [0, 'Miles Davis/', help('music.artist')],
        [1, 'Kind of Blue (1959)/', help('music.album')],
        [2, '01 - So What.flac', help('music.track')],
        [2, '01 - So What.lrc', t('player.lyrics')],
        [2, 'cover.jpg', cover],
        [1, 'The Complete Sessions/', help('music.discs')],
        [2, 'CD1/'],
        [2, 'CD2/'],
      ],
      rules: [help('music.orderRule'), help('music.coverRule')],
    },
    {
      id: 'audiobooks',
      label: t('mediaType.audiobooks'),
      tree: [
        [0, 'Sherlock Holmes/', t('credits.series')],
        [1, '002 - The Sign of the Four/', help('audiobooks.book')],
        [2, '01.mp3', t('player.chapterNumber', { number: '1' })],
        [2, '02.mp3', t('player.chapterNumber', { number: '2' })],
        [2, 'cover.jpg', cover],
      ],
      rules: [help('audiobooks.folderRule'), help('audiobooks.numberRule')],
    },
    {
      id: 'extras',
      label: help('extras.title'),
      tree: [
        [0, 'poster.jpg', help('extras.cover')],
        [0, 'fanart.jpg', help('extras.background')],
        [0, 'movie.nfo', help('extras.nfo')],
        [0, 'Dark - S01E01.de.forced.srt', help('extras.forced')],
        [0, 'Trailers/', help('extras.trailers')],
        [0, 'Extras/', help('extras.bonus')],
      ],
      rules: [help('extras.formatRule'), help('extras.subtitleRule')],
    },
  ]
}

export default function ScannerHelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [page, setPage] = useState('movies')
  const pages = topics(t)
  const topic = pages.find((entry) => entry.id === page) ?? pages[0]
  return (
    <PagedDialog
      open={open}
      onClose={onClose}
      title={t('scanner.help.title')}
      pages={pages}
      page={topic.id}
      onPage={setPage}
      className="sm:h-[min(32rem,84vh)]"
    >
      <ul className="rounded-control bg-fill px-4 py-3">
        {topic.tree.map(([depth, name, meaning]) => {
          const folder = name.endsWith('/')
          const Icon = folder ? FiFolder : FiFile
          return (
            <li key={name} className="flex items-baseline justify-between gap-4 py-1 text-sm">
              <span className="flex min-w-0 items-baseline gap-2" style={{ paddingLeft: `${depth * 1.25}rem` }}>
                <Icon className={`size-3.5 shrink-0 translate-y-0.5 ${folder ? 'text-primary-300' : 'text-ink-40'}`} />
                <span className="min-w-0 break-words">{folder ? name.slice(0, -1) : name}</span>
              </span>
              {meaning && <span className="shrink-0 text-right text-ink-50 max-sm:max-w-[45%] max-sm:shrink">{meaning}</span>}
            </li>
          )
        })}
      </ul>
      <ul className="body-secondary mt-4 space-y-1.5">
        {topic.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </PagedDialog>
  )
}
