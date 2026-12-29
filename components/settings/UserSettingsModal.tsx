// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Per-user settings modal
'use client'

import { useEffect, useState, useRef } from 'react'
import { api } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'
import { useConfirm } from '@/contexts/ConfirmContext'
import { useTheme, normalizePreference, THEME_OPTIONS } from '@/contexts/ThemeContext'
import { getApiErrorMessage } from '@/lib/apiError'
import { useToast } from '@/lib/useToast'
import { LOCALE_LABELS, SUPPORTED_LOCALES, useTranslation } from '@/lib/i18n'
import { normalizeLocale } from '@/lib/i18n/locales'
import { useAudioPreferences, type AudioQuality } from '@/lib/audioPreferences'
import { DEFAULT_AUTOPLAY_COUNTDOWN_SECONDS, getUserPreferences, updateUserPreferences, type UserPreferences } from '@/lib/userPreferences'
import { clampNumberInput } from '@/lib/numberRange'
import { pick } from '@/lib/autosave'
import { blurOnEnter, useAutosave } from '@/lib/useAutosave'
import KidsProfileTab, { KIDS_PROFILE_FORM_ID, type KidsSettings } from './KidsProfileTab'
import MyDevices from './MyDevices'
import SignInHistory from './SignInHistory'
import SignInSettings from './SignInSettings'
import { ActionRow, FormRow, PagedDialog, RowGroup } from '@/components/ui/PagedDialog'
import ProfilePicture from '@/components/settings/ProfilePicture'
import { Field } from '@/components/ui/Typography'
import { SettingRow } from '@/components/ui/Settings'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { ORIGINAL_AUDIO, useContentLanguages, type LanguageOption } from '@/lib/contentLanguages'
import LibraryLanguageOverrides from '@/components/settings/LibraryLanguageOverrides'
import SubtitleAppearanceSettings from '@/components/settings/SubtitleAppearanceSettings'

function languageOptions(options: LanguageOption[]) {
  return options.map((option) => (
    <option key={option.code} value={option.code}>
      {option.count ? `${option.label} (${option.count})` : option.label}
    </option>
  ))
}

type AccountTab = 'account' | 'playback' | 'languages' | 'security' | 'devices' | 'kids'
const AUDIO_QUALITY_OPTIONS: AudioQuality[] = ['original', 'high', 'medium', 'low']

interface UserSettingsModalProps {
  open: boolean
  onClose: () => void
}

export default function UserSettingsModal({ open, onClose }: UserSettingsModalProps) {
  const { t, locale, setLocale } = useTranslation()
  const contentLanguages = useContentLanguages(open)
  const { setTheme } = useTheme()
  const confirm = useConfirm()
  const toast = useToast()
  const { logout, refreshAccount } = useAuth()
  const [audioPrefs, setAudioPrefs] = useAudioPreferences()
  const [tab, setTab] = useState<AccountTab>('account')
  const [loading, setLoading] = useState(true)
  // The account update replaces every field, so each change goes out on top of the last saved account
  const savedAccount = useRef<Record<string, any>>({})
  const {
    draft: account,
    reset: resetAccount,
    edit: editAccount,
    commit: commitAccount,
  } = useAutosave<Record<string, any>>({
    save: async (patch) => {
      const { data } = await api.put('/me/account', { ...savedAccount.current, ...patch })
      savedAccount.current = data
      setLocale(normalizeLocale(data.ui_language))
      setTheme(normalizePreference(data.ui_theme))
      return pick(data, Object.keys(patch))
    },
  })
  const [playbackPrefs, setPlaybackPrefs] = useState<UserPreferences | null>(null)
  const [kidsSettings, setKidsSettings] = useState<KidsSettings | null>(null)
  const [kidsSetupPending, setKidsSetupPending] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [kidsBusy, setKidsBusy] = useState(false)

  const reloadAccount = async () => {
    const { data } = await api.get('/me/account')
    savedAccount.current = data
    resetAccount(data)
  }

  useEffect(() => {
    if (!open) return
    setTab('account')
    setKidsSetupPending(false)
    setDeleting(false)
    setDeletePassword('')
    setLoading(true)
    api
      .get('/me/account')
      .then(({ data }) => {
        savedAccount.current = data
        resetAccount(data)
      })
      .catch(() => toast.error('toast.accountLoadFailed'))
      .finally(() => setLoading(false))
    api
      .get('/me/kids')
      .then(({ data }) => setKidsSettings(data))
      .catch(() => setKidsSettings(null))
    getUserPreferences()
      .then(setPlaybackPrefs)
      .catch(() => setPlaybackPrefs(null))
  }, [open, toast, resetAccount])

  const savePlaybackPref = async (patch: Partial<UserPreferences>) => {
    if (!playbackPrefs) return
    const previous = playbackPrefs
    setPlaybackPrefs({ ...playbackPrefs, ...patch })
    try {
      setPlaybackPrefs(await updateUserPreferences(patch))
    } catch {
      setPlaybackPrefs(previous)
      toast.error('common.saveFailed')
    }
  }

  const kidsProfileOn = Boolean(kidsSettings?.kids_profile_enabled)

  // Kids mode needs a PIN to leave it, so without one the switch only opens the form that sets it
  const toggleKidsProfile = async (enabled: boolean) => {
    setKidsSetupPending(enabled && !kidsSettings?.pin_set)
    if (!kidsSettings || kidsProfileOn === enabled || (enabled && !kidsSettings.pin_set)) return
    try {
      const { data } = await api.put('/me/kids', {
        kids_profile_enabled: enabled,
        max_age: kidsSettings.max_age,
        library_ids: kidsSettings.library_ids,
      })
      setKidsSettings(data)
      await refreshAccount()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('common.saveFailed')))
    }
  }

  const signOut = () => {
    logout()
    onClose()
  }

  const deleteAccount = async () => {
    if (
      !(await confirm({
        title: t('userSettings.deleteConfirm'),
        message: t('userSettings.deleteConfirmHint'),
        confirmLabel: t('common.delete'),
        tone: 'danger',
      }))
    )
      return
    try {
      await api.delete('/me/account', { data: { password: deletePassword }, skipAuthRedirect: true })
      toast.success('userSettings.accountDeleted')
      signOut()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('toast.accountDeleteFailed')))
    }
  }

  const accountPage = account && (
    <>
      <ProfilePicture
        url={account.avatar_url ?? null}
        username={account.username}
        fullName={[account.first_name, account.last_name].filter(Boolean).join(' ')}
        onChange={(avatar_url) => {
          editAccount({ avatar_url })
          void refreshAccount()
        }}
      />
      <RowGroup>
        <SettingRow compact label={t('common.name')}>
          <div className="grid w-full grid-cols-2 gap-2">
            <Input
              aria-label={t('userSettings.firstName')}
              placeholder={t('userSettings.firstName')}
              value={account.first_name || ''}
              onChange={(e) => editAccount({ first_name: e.target.value })}
              onBlur={(e) => commitAccount({ first_name: e.currentTarget.value })}
              onKeyDown={blurOnEnter}
            />
            <Input
              aria-label={t('userSettings.lastName')}
              placeholder={t('userSettings.lastName')}
              value={account.last_name || ''}
              onChange={(e) => editAccount({ last_name: e.target.value })}
              onBlur={(e) => commitAccount({ last_name: e.currentTarget.value })}
              onKeyDown={blurOnEnter}
            />
          </div>
        </SettingRow>
        <SettingRow as="label" compact label={t('common.email')}>
          <Input
            value={account.email}
            onChange={(e) => editAccount({ email: e.target.value })}
            onBlur={(e) => commitAccount({ email: e.currentTarget.value })}
            onKeyDown={blurOnEnter}
          />
        </SettingRow>
      </RowGroup>
      <RowGroup title={t('common.appearance')}>
        <SettingRow as="label" compact label={t('common.language')}>
          <Select
            value={account.ui_language ? normalizeLocale(account.ui_language) : locale}
            onChange={(e) => commitAccount({ ui_language: e.target.value })}
          >
            {SUPPORTED_LOCALES.map((code) => (
              <option key={code} value={code}>
                {LOCALE_LABELS[code]}
              </option>
            ))}
          </Select>
        </SettingRow>
        <SettingRow as="label" compact label={t('userSettings.theme')}>
          <Select value={account.ui_theme ?? ''} onChange={(e) => commitAccount({ ui_theme: e.target.value })}>
            <option value="">{t('userSettings.themeServerDefault')}</option>
            {THEME_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </Select>
        </SettingRow>
      </RowGroup>
      <div className="mt-6 border-t border-line-subtle pt-2">
        <FormRow
          label={t('common.deleteAccount')}
          hint={t('userSettings.deleteAccountHint')}
          action={t('common.delete')}
          danger
          open={deleting}
          onToggle={() => setDeleting(!deleting)}
        >
          <form
            className="flex items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void deleteAccount()
            }}
          >
            <Field label={t('userSettings.currentPassword')} className="min-w-0 flex-1">
              <Input
                type="password"
                name="deletePassword"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </Field>
            <Button type="submit" variant="danger" disabled={!deletePassword}>
              {t('common.deleteAccount')}
            </Button>
          </form>
        </FormRow>
      </div>
    </>
  )

  const playbackPage = account && (
    <>
      {playbackPrefs && (
        <RowGroup title={t('mediaType.videos')}>
          <CheckboxField
            variant="row"
            className="py-3"
            label={t('player.autoSkipIntro')}
            checked={playbackPrefs.auto_skip_intro}
            onChange={(e) => void savePlaybackPref({ auto_skip_intro: e.target.checked })}
          />
          <CheckboxField
            variant="row"
            className="py-3"
            label={t('player.autoplayNext')}
            checked={playbackPrefs.autoplay_next}
            onChange={(e) => void savePlaybackPref({ autoplay_next: e.target.checked })}
          />
          {playbackPrefs.autoplay_next && (
            <ActionRow label={t('account.autoplayCountdown')}>
              <Input
                type="number"
                fullWidth={false}
                min={3}
                max={60}
                className="w-20 text-right"
                value={playbackPrefs.autoplay_countdown_seconds}
                onChange={(e) => setPlaybackPrefs({ ...playbackPrefs, autoplay_countdown_seconds: Number(e.target.value) })}
                onBlur={(e) =>
                  void savePlaybackPref({
                    autoplay_countdown_seconds: clampNumberInput(e.currentTarget, DEFAULT_AUTOPLAY_COUNTDOWN_SECONDS),
                  })
                }
              />
              <span className="body-secondary">{t('common.seconds')}</span>
            </ActionRow>
          )}
        </RowGroup>
      )}
      <RowGroup title={t('account.deviceAudioHeading')}>
        <CheckboxField
          variant="row"
          className="py-3"
          label={t('account.volumeLeveling')}
          description={t('account.volumeLevelingHint')}
          checked={audioPrefs.volumeLeveling}
          onChange={(e) => setAudioPrefs({ ...audioPrefs, volumeLeveling: e.target.checked })}
        />
        {(
          [
            ['streamQuality', t('account.streamQuality')],
            ['downloadQuality', t('account.downloadQuality')],
          ] as const
        ).map(([key, label]) => (
          <SettingRow key={key} as="label" compact label={label}>
            <Select value={audioPrefs[key]} onChange={(e) => setAudioPrefs({ ...audioPrefs, [key]: e.target.value as AudioQuality })}>
              {AUDIO_QUALITY_OPTIONS.map((q) => (
                <option key={q} value={q}>
                  {t(`quality.${q}`)}
                </option>
              ))}
            </Select>
          </SettingRow>
        ))}
      </RowGroup>
    </>
  )

  const languagePage = account && (
    <>
      <RowGroup title={t('userSettings.languages')}>
        <SettingRow as="label" compact label={t('common.audio')} hint={t('userSettings.preferredAudioHint')}>
          <Select
            value={account.preferred_audio_language || ''}
            onChange={(e) => commitAccount({ preferred_audio_language: e.target.value || null })}
          >
            <option value="">{t('lang.auto')}</option>
            <option value={ORIGINAL_AUDIO}>{t('common.originalLanguage')}</option>
            {languageOptions(contentLanguages.audio)}
          </Select>
        </SettingRow>
        <SettingRow as="label" compact label={t('common.subtitles')}>
          <Select
            value={account.preferred_subtitle_language || ''}
            onChange={(e) => commitAccount({ preferred_subtitle_language: e.target.value || null })}
          >
            <option value="">{t('player.subtitlesOff')}</option>
            {languageOptions(contentLanguages.subtitle)}
          </Select>
        </SettingRow>
        <CheckboxField
          variant="row"
          className="py-3"
          label={t('userSettings.subtitlesForeignAudio')}
          description={t('userSettings.subtitlesForeignAudioHint')}
          checked={account.subtitles_when_foreign_audio}
          disabled={!account.preferred_audio_language}
          onChange={(e) => commitAccount({ subtitles_when_foreign_audio: e.target.checked })}
        />
      </RowGroup>
      <LibraryLanguageOverrides />
      {playbackPrefs && <SubtitleAppearanceSettings appearance={playbackPrefs} onChange={(patch) => void savePlaybackPref(patch)} />}
    </>
  )

  const securityPage = account && (
    <>
      <SignInSettings account={account} onChanged={reloadAccount} onPasswordChanged={signOut} />
      <RowGroup title={t('userSettings.signInHistory')}>
        <SignInHistory endpoint="/me/sign-ins" />
      </RowGroup>
    </>
  )

  const kidsOn = kidsProfileOn || kidsSetupPending
  const kidsPage = (
    <>
      <RowGroup>
        <CheckboxField
          variant="row"
          className="py-3"
          label={t('userSettings.parentMode')}
          description={t('userSettings.parentModeHint')}
          checked={kidsOn}
          onChange={(e) => void toggleKidsProfile(e.target.checked)}
        />
      </RowGroup>
      {kidsOn && (
        <div className="mt-6">
          <KidsProfileTab
            onBusyChange={setKidsBusy}
            settings={
              kidsSettings ?? { kids_profile_enabled: false, kids_mode_active: false, max_age: 12, pin_set: false, library_ids: [] }
            }
            onSaved={async (updated) => {
              setKidsSettings(updated)
              setKidsSetupPending(false)
              await refreshAccount()
            }}
          />
        </div>
      )}
    </>
  )

  const pages = [
    { id: 'account', label: t('common.account') },
    { id: 'playback', label: t('common.playback') },
    { id: 'languages', label: t('userSettings.languagesTab') },
    { id: 'security', label: t('userSettings.security') },
    { id: 'devices', label: t('userSettings.devices') },
    { id: 'kids', label: t('kids.mode'), note: kidsProfileOn ? t('common.on') : undefined },
  ]

  return (
    <PagedDialog
      open={open}
      onClose={onClose}
      title={t('userSettings.title')}
      pages={pages}
      page={tab}
      onPage={(id) => setTab(id as AccountTab)}
      footer={
        !loading && account && tab === 'kids' && kidsOn ? (
          <Button type="submit" form={KIDS_PROFILE_FORM_ID} variant="primary" disabled={kidsBusy}>
            {t('common.save')}
          </Button>
        ) : undefined
      }
    >
      {loading || !account ? (
        <p className="body-secondary">{t('common.loading')}</p>
      ) : (
        <>
          {tab === 'account' && accountPage}
          {tab === 'playback' && playbackPage}
          {tab === 'languages' && languagePage}
          {tab === 'security' && securityPage}
          {tab === 'devices' && <MyDevices />}
          {tab === 'kids' && kidsPage}
        </>
      )}
    </PagedDialog>
  )
}
