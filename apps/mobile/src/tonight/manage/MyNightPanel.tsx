import { Ionicons } from '@expo/vector-icons';
import type { MeProfile } from '@nomad/api-kjbox';
import { isolate, useTranslations } from '@nomad/i18n';
import { colors, Tappable, Text } from '@nomad/ui';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { I18nManager, View } from 'react-native';

import type { NomadNight } from '../nightStore';
import { FriendNameSheet } from './FriendBanner';
import { PhoneSheet, useStoredPhone } from './PhoneSheet';
import { RenameSheet } from './RenameSheet';
import { tipsAvailable } from './tipsAvailable';

/** Opens the request flow for a friend (A.10, A.14). */
export const openFriendFlow = (name: string) => router.push({ pathname: '/tonight/search', params: { friend: name } });

export type MyNightPanelProps = {
  night: NomadNight;
  userKey: string | null;
  profile: MeProfile | null;
  /** The singer has live songs of their own (phone goes through PUT /me now, not with the next request). */
  hasOwnSongs: boolean;
  /** GET /night features.tips. */
  tips: boolean;
  notify: (text: string) => void;
};

/** One labelled option: the whole row is the target, with its current value or a chevron at the end. */
function OptionRow({ testID, label, value, last, onPress, children }: { testID: string; label?: string; value?: string; last?: boolean; onPress: () => void; children?: ReactNode }) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      feedback="fill"
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 py-2 ${last ? '' : 'border-b border-border'}`}
    >
      <View className="flex-1">{children ?? <Text>{label}</Text>}</View>
      {value ? (
        <Text variant="label" className="text-muted">
          {value}
        </Text>
      ) : null}
      <Ionicons
        name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'}
        size={18}
        color={colors.muted}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </Tappable>
  );
}

/**
 * "Your night": the singer's own options for tonight, as flat labelled rows in one group under the rotation: name
 * (with the rename guard), "Text me when I'm up", a song for a friend and tipping the host (spec §4.1 Name, Phone /
 * SMS, Song for a friend, Tips). Every option is visible and labelled (A.105: nothing behind a gesture or a menu),
 * and none is as heavy as Request a song.
 */
export function MyNightPanel({ night, userKey, profile, hasOwnSongs, tips, notify }: MyNightPanelProps) {
  const t = useTranslations('tonight.manage');
  const phone = useStoredPhone(userKey) ?? profile?.phone ?? null;
  const [sheet, setSheet] = useState<'name' | 'phone' | 'friend' | null>(null);
  const name = profile?.name ?? '';
  const close = () => setSheet(null);
  const showTips = tips && tipsAvailable();

  return (
    <View testID="tonight-my-night" className="pt-4">
      <Text variant="subtitle" className="pb-1">
        {t('options.title')}
      </Text>
      {name ? (
        <OptionRow testID="tonight-edit-name" value={t('name.edit')} onPress={() => setSheet('name')}>
          <Text testID="tonight-singing-as">{t('name.singingAs', { name: isolate(name) })}</Text>
        </OptionRow>
      ) : null}
      {phone ? (
        <OptionRow testID="tonight-phone-change" value={t('phone.change')} onPress={() => setSheet('phone')}>
          <Text testID="tonight-phone-status">
            {hasOwnSongs ? t('phone.status', { phone: isolate(phone) }) : t('phone.statusNext', { phone: isolate(phone) })}
          </Text>
        </OptionRow>
      ) : (
        <OptionRow testID="tonight-phone-add" label={t('phone.title')} onPress={() => setSheet('phone')} />
      )}
      <OptionRow testID="tonight-friend-open" label={t('friend.title')} last={!showTips} onPress={() => setSheet('friend')} />
      {showTips ? <OptionRow testID="tonight-tips-open" label={t('tips.title')} last onPress={() => router.push('/tonight/tips')} /> : null}

      <RenameSheet
        visible={sheet === 'name'}
        night={night}
        userKey={userKey}
        currentName={name}
        onClose={close}
        onSaved={() => notify(t('name.saved'))}
        onFriend={openFriendFlow}
      />
      <PhoneSheet visible={sheet === 'phone'} night={night} userKey={userKey} hasOwnSongs={hasOwnSongs} onClose={close} />
      <FriendNameSheet
        visible={sheet === 'friend'}
        onClose={close}
        onPick={(n) => {
          close();
          openFriendFlow(n);
        }}
      />
    </View>
  );
}
