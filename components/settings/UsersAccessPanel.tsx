// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin users and access panel for accounts, password resets, library grants and the default grants for new users
'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useConfirm } from '@/contexts/ConfirmContext'
import { useAuth } from '@/contexts/AuthContext'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { loadServerSettings, saveServerSettings } from '@/lib/serverSettings'
import { getApiErrorMessage } from '@/lib/apiError'
import { useAutosave } from '@/lib/useAutosave'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { DisclosureRow } from '@/components/ui/Disclosure'
import { Input, Select } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Badge } from '@/components/ui/Badge'
import { RetryAlert } from '@/components/ui/Alert'
import { Field, SubHeading } from '@/components/ui/Typography'
import { SettingsSection } from '@/components/ui/Settings'
import { Tabs } from '@/components/ui/Tabs'
import { LibraryAccessList, type LibraryAccessItem } from '@/components/settings/LibraryAccessList'
import CreateUserDialog from '@/components/settings/CreateUserDialog'
import SignInHistory from '@/components/settings/SignInHistory'

interface UserRow {
  id: string
  username: string
  email: string
  is_admin: boolean
  locked: boolean
  two_factor_enabled: boolean
  first_name?: string | null
  last_name?: string | null
  auth_provider?: string
  link_pending?: boolean
  created_at: string
  avatar_url?: string | null
}

interface UserLibrary extends LibraryAccessItem {
  granted: boolean
}

type Tab = 'users' | 'defaults'

const GRANT_DEBOUNCE_MS = 500

function toggled(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}

export default function UsersAccessPanel() {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const { sso, user: me } = useAuth()
  const signInProviders = [...(sso.password ? [sso.password] : []), ...sso.redirect]
  const [linkProviders, setLinkProviders] = useState<Record<string, string>>({})
  const [tab, setTab] = useState<Tab>('users')
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [expandedUser, setExpandedUser] = useState<string | null>(null)
  const [userLibraries, setUserLibraries] = useState<Record<string, UserLibrary[]>>({})
  const [librariesFailed, setLibrariesFailed] = useState<Record<string, boolean>>({})
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [libraries, setLibraries] = useState<LibraryAccessItem[]>([])
  const [creating, setCreating] = useState(false)
  const [linksAvailable, setLinksAvailable] = useState(false)
  const grants = useAutosave<Record<string, string[]>>({
    save: async (patch) => {
      for (const [userId, ids] of Object.entries(patch)) {
        await api.put(`/admin/users/${userId}/libraries`, { library_ids: ids })
      }
    },
  })
  const defaults = useAutosave<{ default_library_ids: string[] }>({
    save: async (patch) => {
      await saveServerSettings('/settings/server', patch)
    },
  })
  const { reset: resetGrants, accept: acceptGrants } = grants
  const { reset: resetDefaults } = defaults

  useEffect(() => resetGrants({}), [resetGrants])

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const [usersRes, librariesRes, settings] = await Promise.all([
        api.get('/admin/users'),
        api.get('/libraries'),
        loadServerSettings('/settings/server'),
      ])
      setUsers(usersRes.data.users || [])
      setLinksAvailable(usersRes.data.password_links === true)
      setLibraries(librariesRes.data || [])
      resetDefaults({ default_library_ids: settings.default_library_ids || [] })
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [resetDefaults])

  useEffect(() => {
    load()
  }, [load])

  const patchUser = (id: string, changes: Partial<UserRow>) =>
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...changes } : u)))

  const saveUser = async (user: UserRow, changes: Partial<UserRow>) => {
    setBusy(true)
    try {
      await api.put(`/admin/users/${user.id}`, changes)
      patchUser(user.id, changes)
      toast.successMessage(t('toast.userUpdated'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('toast.userUpdateFailed')))
    } finally {
      setBusy(false)
    }
  }

  const resetPassword = async (user: UserRow) => {
    const pw = resetPasswords[user.id] || ''
    if (pw.length < 8) {
      toast.errorMessage(t('profilesAccess.passwordMinLength'))
      return
    }
    setBusy(true)
    try {
      await api.put(`/admin/users/${user.id}/password`, { new_password: pw })
      setResetPasswords((prev) => ({ ...prev, [user.id]: '' }))
      toast.successMessage(t('profilesAccess.passwordReset'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('reset.error')))
    } finally {
      setBusy(false)
    }
  }

  // Gives a directory-linked account a local password again, so an admin can retire the directory plugin without locking anyone out
  const detachDirectory = async (user: UserRow) => {
    const pw = resetPasswords[user.id] || ''
    if (pw.length < 8) {
      toast.errorMessage(t('profilesAccess.passwordMinLength'))
      return
    }
    if (!(await confirm({ title: t('profilesAccess.detachConfirm', { username: user.username }), message: t('profilesAccess.detachConfirmHint'), confirmLabel: t('profilesAccess.detachDirectory') }))) return
    setBusy(true)
    try {
      await api.post(`/admin/users/${user.id}/detach`, { new_password: pw })
      setResetPasswords((prev) => ({ ...prev, [user.id]: '' }))
      patchUser(user.id, { auth_provider: '' })
      toast.successMessage(t('profilesAccess.detached'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilesAccess.detachFailed'), t))
    } finally {
      setBusy(false)
    }
  }

  const linkDirectory = async (user: UserRow) => {
    const provider = signInProviders.find((p) => p.plugin_id === linkProviders[user.id]) ?? signInProviders[0]
    if (!provider) return
    if (!(await confirm({ title: t('profilesAccess.linkConfirm', { username: user.username, provider: provider.name }), message: t('profilesAccess.linkConfirmHint', { username: user.username, provider: provider.name }), confirmLabel: t('profilesAccess.linkDirectory') }))) return
    setBusy(true)
    try {
      await api.post(`/admin/users/${user.id}/link`, { provider: provider.plugin_id })
      setResetPasswords((prev) => ({ ...prev, [user.id]: '' }))
      patchUser(user.id, { auth_provider: provider.plugin_id, link_pending: true })
      toast.successMessage(t('profilesAccess.linked'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilesAccess.linkFailed'), t))
    } finally {
      setBusy(false)
    }
  }

  const clearTwoFactor = async (user: UserRow) => {
    if (!(await confirm({ title: t('profilesAccess.clearTwoFactorConfirm', { username: user.username }), message: t('profilesAccess.clearTwoFactorConfirmHint'), confirmLabel: t('common.remove'), tone: 'danger' }))) return
    setBusy(true)
    try {
      await api.delete(`/admin/users/${user.id}/totp`)
      patchUser(user.id, { two_factor_enabled: false })
      toast.successMessage(t('profilesAccess.twoFactorCleared'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilesAccess.twoFactorClearFailed')))
    } finally {
      setBusy(false)
    }
  }

  const removePicture = async (user: UserRow) => {
    setBusy(true)
    try {
      await api.delete(`/admin/users/${user.id}/avatar`)
      patchUser(user.id, { avatar_url: null })
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('userSettings.pictureRemoveFailed')))
    } finally {
      setBusy(false)
    }
  }

  const deleteUser = async (user: UserRow) => {
    if (!(await confirm({ title: t('profilesAccess.deleteUserConfirm', { username: user.username }), message: t('profilesAccess.deleteUserConfirmHint'), confirmLabel: t('common.delete'), tone: 'danger' }))) return
    setBusy(true)
    try {
      await api.delete(`/admin/users/${user.id}`)
      setUsers((prev) => prev.filter((u) => u.id !== user.id))
      toast.successMessage(t('profilesAccess.userDeleted'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilesAccess.userDeleteFailed')))
    } finally {
      setBusy(false)
    }
  }

  const loadUserLibraries = async (userId: string) => {
    setLibrariesFailed((prev) => ({ ...prev, [userId]: false }))
    try {
      const { data } = await api.get(`/admin/users/${userId}/libraries`)
      const libs: UserLibrary[] = data.libraries || []
      setUserLibraries((prev) => ({ ...prev, [userId]: libs }))
      acceptGrants({ [userId]: libs.filter((lib) => lib.granted).map((lib) => lib.id) })
    } catch {
      setLibrariesFailed((prev) => ({ ...prev, [userId]: true }))
    }
  }

  const toggleExpand = async (user: UserRow) => {
    if (expandedUser === user.id) {
      setExpandedUser(null)
      return
    }
    setExpandedUser(user.id)
    if (!userLibraries[user.id]) await loadUserLibraries(user.id)
  }

  const toggleLibraryGrant = (userId: string, libId: string) =>
    grants.commit({ [userId]: toggled(grants.draft?.[userId] ?? [], libId) }, GRANT_DEBOUNCE_MS)

  const toggleDefaultLibrary = (libId: string) =>
    defaults.commit({ default_library_ids: toggled(defaults.draft?.default_library_ids ?? [], libId) }, GRANT_DEBOUNCE_MS)

  return (
    <SettingsSection>
      <CreateUserDialog open={creating} linksAvailable={linksAvailable} onClose={() => setCreating(false)} onCreated={() => void load()} />
      {loading ? (
        <p className="body-secondary py-4">{t('common.loading')}</p>
      ) : failed ? (
        <RetryAlert retryLabel={t('common.retry')} onRetry={() => void load()}>
          {t('profilesAccess.loadFailed')}
        </RetryAlert>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              items={[
                { id: 'users', label: t('common.users') },
                { id: 'defaults', label: t('profilesAccess.tabDefaults') },
              ]}
              active={tab}
              onChange={(id) => setTab(id as Tab)}
              variant="soft"
            />
            <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
              {t('profilesAccess.createUser')}
            </Button>
          </div>

          {tab === 'users' && (
            <div>
              {users.length === 0 ? (
                <p className="body-secondary">{t('profilesAccess.noUsers')}</p>
              ) : (
                users.map((user) => {
                  const libs = userLibraries[user.id] || []
                  const grantedIds = user.is_admin ? libs.map((lib) => lib.id) : (grants.draft?.[user.id] ?? [])
                  return (
                    <div key={user.id} className={expandedUser === user.id ? 'rounded-control bg-fill' : undefined}>
                      <DisclosureRow open={expandedUser === user.id} hoverFill={expandedUser !== user.id} onClick={() => void toggleExpand(user)}>
                        <Avatar url={user.avatar_url} name={user.first_name || user.username} />
                        <span className="min-w-0 flex-1 block">
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="max-w-full font-semibold truncate">{user.username}</span>
                            {user.is_admin && <Badge tone="accent">{t('profilesAccess.badgeAdmin')}</Badge>}
                            {user.locked && <Badge tone="danger">{t('profilesAccess.badgeLocked')}</Badge>}
                            {user.two_factor_enabled && <Badge tone="success">2FA</Badge>}
                            {user.auth_provider && <Badge tone="neutral" title={user.auth_provider}>{t('common.directory')}</Badge>}
                          </span>
                          <span className="block caption truncate">{user.email}</span>
                        </span>
                      </DisclosureRow>

                      {expandedUser === user.id && (
                        <div className="pb-5 px-2 space-y-5">
                          <div className="grid sm:grid-cols-2 gap-3">
                            <Field label={t('common.username')}>
                              <Input
                                value={user.username}
                                onChange={(e) => patchUser(user.id, { username: e.target.value })}
                              />
                            </Field>
                            <Field label={t('common.email')}>
                              <Input
                                value={user.email}
                                onChange={(e) => patchUser(user.id, { email: e.target.value })}
                              />
                            </Field>
                          </div>
                          <div className="flex flex-wrap gap-4">
                            <CheckboxField
                              control="switch"
                              label={t('common.administrator')}
                              checked={user.is_admin}
                              onChange={(e) => saveUser(user, { is_admin: e.target.checked })}
                            />
                            <CheckboxField
                              control="switch"
                              label={t('profilesAccess.lockedSignInBlocked')}
                              checked={user.locked}
                              onChange={(e) => saveUser(user, { locked: e.target.checked })}
                            />
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => saveUser(user, { username: user.username, email: user.email })}
                              disabled={busy}
                            >
                              {t('profilesAccess.saveNameEmail')}
                            </Button>
                          </div>

                          <div className="space-y-2">
                            <SubHeading>{t('profilesAccess.libraryAccess')}</SubHeading>
                            {user.is_admin && <p className="caption">{t('profilesAccess.adminFullAccess')}</p>}
                            {librariesFailed[user.id] ? (
                              <RetryAlert retryLabel={t('common.retry')} onRetry={() => void loadUserLibraries(user.id)}>
                                {t('libraryActions.loadFailed')}
                              </RetryAlert>
                            ) : (
                              <LibraryAccessList
                                libraries={libs}
                                selectedIds={grantedIds}
                                onToggle={(id) => toggleLibraryGrant(user.id, id)}
                                disabled={user.is_admin}
                                emptyLabel={userLibraries[user.id] ? t('profilesAccess.noLibraries') : t('common.loading')}
                              />
                            )}
                          </div>

                          <div className="space-y-2">
                            {user.auth_provider && (
                              <p className="caption">
                                {user.link_pending
                                  ? t('profilesAccess.linkPending', { username: user.username, plugin: user.auth_provider })
                                  : t('profilesAccess.directoryLinked', { plugin: user.auth_provider })}
                              </p>
                            )}
                            <div className="flex flex-col sm:flex-row gap-2">
                              <Input
                                type="password"
                                fullWidth={false}
                                value={resetPasswords[user.id] || ''}
                                onChange={(e) => setResetPasswords((prev) => ({ ...prev, [user.id]: e.target.value }))}
                                placeholder={t('profilesAccess.newPasswordPlaceholder')}
                                className="flex-1 text-sm"
                              />
                              {user.auth_provider ? (
                                <Button variant="secondary" size="sm" onClick={() => detachDirectory(user)} disabled={busy}>
                                  {t('profilesAccess.detachDirectory')}
                                </Button>
                              ) : (
                                <Button variant="secondary" size="sm" onClick={() => resetPassword(user)} disabled={busy}>
                                  {t('profilesAccess.resetPassword')}
                                </Button>
                              )}
                            </div>
                            {!user.auth_provider && signInProviders.length > 0 && user.id !== me?.id && (
                              <>
                                <div className="flex flex-col sm:flex-row gap-2">
                                  {signInProviders.length > 1 && (
                                    <Select
                                      fullWidth={false}
                                      aria-label={t('profilesAccess.linkProvider')}
                                      value={linkProviders[user.id] ?? signInProviders[0].plugin_id}
                                      onChange={(e) => setLinkProviders((prev) => ({ ...prev, [user.id]: e.target.value }))}
                                      className="flex-1 text-sm"
                                    >
                                      {signInProviders.map((p) => (
                                        <option key={p.plugin_id} value={p.plugin_id}>{p.name}</option>
                                      ))}
                                    </Select>
                                  )}
                                  <Button variant="secondary" size="sm" onClick={() => linkDirectory(user)} disabled={busy}>
                                    {t('profilesAccess.linkDirectory')}
                                  </Button>
                                </div>
                                <p className="caption">{t('profilesAccess.linkHint')}</p>
                              </>
                            )}
                          </div>

                          <div className="space-y-2">
                            <SubHeading>{t('profilesAccess.signInHistory')}</SubHeading>
                            <SignInHistory endpoint={`/admin/users/${user.id}/sign-ins`} />
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {user.two_factor_enabled && (
                              <Button variant="secondary" size="sm" onClick={() => clearTwoFactor(user)} disabled={busy}>
                                {t('profilesAccess.clearTwoFactor')}
                              </Button>
                            )}
                            {user.avatar_url && (
                              <Button variant="secondary" size="sm" onClick={() => removePicture(user)} disabled={busy}>
                                {t('userSettings.removePicture')}
                              </Button>
                            )}
                            <Button variant="danger" size="sm" onClick={() => deleteUser(user)} disabled={busy}>
                              {t('common.deleteAccount')}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          )}

          {tab === 'defaults' && (
            <div className="space-y-4">
              <p className="body-secondary">{t('profilesAccess.defaultAccessHint')}</p>
              <LibraryAccessList
                libraries={libraries}
                selectedIds={defaults.draft?.default_library_ids ?? []}
                onToggle={toggleDefaultLibrary}
                emptyLabel={t('profilesAccess.noLibraries')}
              />
            </div>
          )}
        </div>
      )}
    </SettingsSection>
  )
}
