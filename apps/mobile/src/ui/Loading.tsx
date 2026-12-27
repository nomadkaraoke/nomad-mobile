import { useTranslations } from '@nomad/i18n';
import { NomadLoader } from '@nomad/ui';

export type LoadingProps = {
  testID: string;
  /** What is loading, when "Loading…" would not say enough. */
  label?: string;
  /** The wait is a search: "Searching…". */
  searching?: boolean;
};

/**
 * A wait for a screen or a section, in words: the N strip with "Loading…" under it (or "Searching…", or the
 * caller's sentence). Never a bare spinner: it says nothing to a screen reader and little to anyone else.
 */
export function Loading({ testID, label, searching }: LoadingProps) {
  const t = useTranslations('common');
  return <NomadLoader testID={testID} label={label ?? t(searching ? 'searching' : 'loading')} />;
}
