import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';
import { colors } from './tokens';

export type StateIcon = ComponentProps<typeof Ionicons>['name'];

/** A button under a state view; `label` is translated by the caller. */
export type StateAction = { label: string; onPress: () => void; testID: string };

type Layout = {
  /**
   * `screen`: centred in the free space of a page whose header and tabs stay put. `inline`: start-aligned inside
   * a section or shelf, where the rest of the page carries on around it.
   */
  layout?: 'screen' | 'inline';
};

export type EmptyStateProps = Layout & {
  testID: string;
  /** An Ionicons outline name. Optional: plain words are often enough. */
  icon?: StateIcon;
  /** What will be here. */
  title: string;
  /** One sentence on how to get it. */
  body?: string;
  action?: StateAction;
  secondaryAction?: StateAction;
};

type StateViewProps = Omit<EmptyStateProps, 'icon'> & { icon?: StateIcon | null; live?: boolean; quietAction?: boolean };

function StateView({ testID, icon, title, body, action, secondaryAction, layout = 'screen', live, quietAction }: StateViewProps) {
  const screen = layout === 'screen';
  const centred = screen ? 'text-center' : '';
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={live ? 'polite' : undefined}
      className={screen ? 'flex-1 items-center justify-center gap-4 py-12' : 'items-start gap-3 py-4'}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={screen ? 48 : 32}
          color={colors.muted}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
      <View className={`gap-1 ${screen ? 'items-center' : ''}`}>
        <Text variant="subtitle" className={centred}>
          {title}
        </Text>
        {body ? (
          <Text variant="muted" className={centred}>
            {body}
          </Text>
        ) : null}
      </View>
      {action || secondaryAction ? (
        <View className={`gap-2 ${screen ? 'w-full' : ''}`}>
          {action ? (
            <Button testID={action.testID} variant={quietAction ? 'secondary' : 'primary'} label={action.label} onPress={action.onPress} />
          ) : null}
          {secondaryAction ? (
            <Button testID={secondaryAction.testID} variant="secondary" label={secondaryAction.label} onPress={secondaryAction.onPress} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Nothing here yet: says what will appear and how to get it, with up to two actions (the first is the primary).
 * Also for "no results for these filters". Never for a failure: that is ErrorState.
 */
export function EmptyState(props: EmptyStateProps) {
  return <StateView {...props} />;
}

export type ErrorStateProps = Layout & {
  testID: string;
  /** Defaults to a neutral alert circle; pass `null` for none. */
  icon?: StateIcon | null;
  /** What happened. */
  title: string;
  /** What to do about it, in one sentence. */
  body?: string;
  /** Usually "Try again". Neutral, not pink: retrying is not the page's main action. */
  action?: StateAction;
  secondaryAction?: StateAction;
};

/**
 * Something failed to load, in place of only the part that failed. Neutral colours (red is for the short failure
 * line next to a control), and announced to screen readers on Android; iOS callers can add useAnnounce.
 */
export function ErrorState({ icon = 'alert-circle-outline', ...rest }: ErrorStateProps) {
  return <StateView {...rest} icon={icon} live quietAction />;
}

export type SignedOutPromptProps = {
  testID: string;
  /** What this part of the app is for. */
  title: string;
  /** One line each: what signing in gets you here. */
  body: string[];
  /** Usually "Sign in". */
  primary: StateAction;
  /** A way forward without an account ("Find a song"). */
  secondary?: StateAction;
};

/** What a signed-out person sees where their own things would be: what the tab is for, then the way in. */
export function SignedOutPrompt({ testID, title, body, primary, secondary }: SignedOutPromptProps) {
  return (
    <View testID={testID} className="gap-4 py-4">
      <View className="gap-2">
        <Text variant="subtitle">{title}</Text>
        {body.map((line, i) => (
          <Text key={i} variant="muted" testID={`${testID}-line-${i}`}>
            {line}
          </Text>
        ))}
      </View>
      <View className="gap-2">
        <Button testID={primary.testID} label={primary.label} onPress={primary.onPress} />
        {secondary ? <Button testID={secondary.testID} variant="secondary" label={secondary.label} onPress={secondary.onPress} /> : null}
      </View>
    </View>
  );
}
