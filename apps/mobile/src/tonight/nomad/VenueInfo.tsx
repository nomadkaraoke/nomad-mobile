import type { NightOpen } from '@nomad/api-kjbox';
import { useTranslations } from '@nomad/i18n';
import { Icon, Tappable, Text, type IconName } from '@nomad/ui';
import { Linking, View } from 'react-native';

/** The app's own notices, each with the icon shown beside its text. */
const BUILT_IN: Record<string, IconName> = {
  chargers: 'battery-charging-outline',
  lyricsScreen: 'tv-outline',
  duets: 'people-outline',
  moreSongs: 'add-circle-outline',
  tipsHelp: 'heart-outline',
  wifi: 'wifi-outline',
  water: 'water-outline',
  photos: 'camera-outline',
};
const SOCIALS = ['instagram', 'facebook', 'tiktok', 'youtube', 'x', 'website'] as const;

/** A notice row: host-written ones carry the host's own icon in their text, so they have no `icon`. */
type Notice = { key: string; icon?: IconName; text: string };

function LinkButton({ testID, label, url }: { testID: string; label: string; url: string }) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => void Linking.openURL(url)}
      className="min-h-11 justify-center rounded-md border border-border px-3"
    >
      <Text>{label}</Text>
    </Tappable>
  );
}

/**
 * Venue info (spec §4.1, A.90): switched-on notices as icon and text rows (the app's icon and copy for built-in keys;
 * the host's own icon and text, as typed, for host-written or host-edited ones), the host's message, socials and "Contact the host".
 */
export function VenueInfo({ night }: { night: NightOpen }) {
  const t = useTranslations('tonight.night');
  const notices = night.notices
    .map((key): Notice | null => {
      const def = night.notice_defs[key];
      if (def) return { key, text: `${def.icon} ${def.text}`.trim() };
      const icon = Object.hasOwn(BUILT_IN, key) ? BUILT_IN[key] : undefined;
      return icon ? { key, icon, text: t(`venue.notices.${key}`) } : null;
    })
    .filter((n): n is Notice => n !== null);
  const socials = SOCIALS.filter((k) => night.social[k]);
  const phone = night.contact.phone;
  const email = night.contact.email;
  if (!notices.length && !night.footer_message && !socials.length && !phone && !email) return null;
  return (
    <View testID="tonight-venue" className="gap-2 pt-4">
      <Text className="text-lg font-bold">{t('venue.title')}</Text>
      {notices.map((n) => (
        <View key={n.key} className="flex-row items-start gap-2">
          {n.icon ? (
            <View className="pt-0.5">
              <Icon name={n.icon} tone="muted" />
            </View>
          ) : null}
          <Text testID={`tonight-notice-${n.key}`} className="flex-1">
            {n.text}
          </Text>
        </View>
      ))}
      {night.footer_message ? (
        <View className="gap-1 rounded-lg bg-card p-3">
          <Text variant="muted">{t('venue.message')}</Text>
          <Text testID="tonight-host-message">{night.footer_message}</Text>
        </View>
      ) : null}
      {phone || email ? (
        <View className="gap-1">
          <Text variant="muted">{t('venue.contact')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {phone ? <LinkButton testID="tonight-contact-text" label={t('venue.text')} url={`sms:${phone}`} /> : null}
            {phone ? <LinkButton testID="tonight-contact-call" label={t('venue.call')} url={`tel:${phone}`} /> : null}
            {email ? <LinkButton testID="tonight-contact-email" label={t('venue.email')} url={`mailto:${email}`} /> : null}
          </View>
        </View>
      ) : null}
      {socials.length ? (
        <View className="gap-1">
          <Text variant="muted">{t('venue.followUs')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {socials.map((k) => (
              <LinkButton key={k} testID={`tonight-social-${k}`} label={t(`venue.social.${k}`)} url={night.social[k]!} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
