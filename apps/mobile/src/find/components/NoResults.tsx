import { isolate, useTranslations } from '@nomad/i18n';
import { EmptyState } from '@nomad/ui';

export type NoResultsProps = {
  query: string;
  /** The venue library the search was limited to, already translated ("KaraFun"); null when it searched them all. */
  library: string | null;
  /** Sets the library to Any; the query stays, so the search runs again by itself. */
  onAllLibraries: () => void;
  /** Absent while the describe box is already open above: its own button is then the screen's primary. */
  onDescribe?: () => void;
};

/**
 * A search that found nothing. With a venue library on, the first thing offered is the same search in every
 * library: a KaraFun-only miss must not read as "this song doesn't exist". Describing the song is always offered.
 * The sticky make bar stays below, from the screen.
 */
export function NoResults({ query, library, onAllLibraries, onDescribe }: NoResultsProps) {
  const t = useTranslations('find');
  const describe = onDescribe ? { testID: 'no-results-describe', label: t('describeIt'), onPress: onDescribe } : undefined;
  const all = { testID: 'no-results-all-libraries', label: t('searchAllLibraries'), onPress: onAllLibraries };
  return (
    <EmptyState
      testID="discover-no-results"
      layout="inline"
      title={t('noResults', { query: isolate(query) })}
      body={library ? t('noResultsLibrary', { library }) : undefined}
      action={describe ? (library ? all : describe) : undefined}
      secondaryAction={library ? (describe ?? all) : undefined}
    />
  );
}
